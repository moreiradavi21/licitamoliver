// Radar automático dos agentes. Chamado pelo job agendado (rota /api/public/agentes-diario)
// a cada hora, e pelo botão "Iniciar" na página Agentes.
// Só roda para quem ligou o radar automático, das 8h às 16h no horário de Manaus.
// Vermelhos trazidos pelo radar são excluídos; amarelos ficam para análise do usuário;
// verdes vão para o agente 2, que deixa as mensagens de cotação prontas.
import { analisarCore, buscarCore, type Db } from "@/lib/agentes-core.server";
import { cotarOportunidade, preencherNichos } from "@/lib/agente2.server";

const MAX_ANALISES_POR_CICLO = 15;
export const HORA_INICIO = 8;
export const HORA_FIM = 16;

/** Hora cheia atual em Manaus (UTC-4, sem horário de verão). */
export function horaManaus(agora = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Manaus",
      hour: "numeric",
      hourCycle: "h23",
    }).format(agora),
  );
}

export function dentroDoHorario(agora = new Date()) {
  const h = horaManaus(agora);
  return h >= HORA_INICIO && h <= HORA_FIM;
}

export interface ResumoCiclo {
  userId: string;
  buscas: number;
  novas: number;
  analisadas: number;
  verdes: number;
  amarelas: number;
  vermelhasExcluidas: number;
  rascunhos: number;
  enviadas: number;
  falhas: string[];
}

/** Job agendado: roda um ciclo para cada usuário com o radar automático ligado. */
export async function rodarRadarAutomatico(supabase: Db, agora = new Date()) {
  if (!dentroDoHorario(agora)) return { foraDoHorario: true, resumos: [] as ResumoCiclo[] };
  const { data: configs, error } = await supabase
    .from("agentes_config")
    .select("user_id")
    .eq("radar_automatico", true);
  if (error) throw new Error(error.message);
  const resumos: ResumoCiclo[] = [];
  for (const c of configs ?? []) {
    try {
      resumos.push(await rodarCiclo(supabase, c.user_id, "Radar automático"));
    } catch (e) {
      console.error(`[agentes] ciclo falhou para ${c.user_id}:`, e);
    }
  }
  return { foraDoHorario: false, resumos };
}

/** Um ciclo completo para um usuário: busca, analisa, exclui vermelhos e cota verdes. */
export async function rodarCiclo(
  supabase: Db,
  userId: string,
  origem: string,
  maxAnalises = MAX_ANALISES_POR_CICLO,
): Promise<ResumoCiclo> {
  const r: ResumoCiclo = {
    userId,
    buscas: 0,
    novas: 0,
    analisadas: 0,
    verdes: 0,
    amarelas: 0,
    vermelhasExcluidas: 0,
    rascunhos: 0,
    enviadas: 0,
    falhas: [],
  };

  // Agente 1 · busca: roda todas as buscas ativas.
  const { data: buscas, error } = await supabase
    .from("radar_buscas")
    .select("*")
    .eq("user_id", userId)
    .eq("ativo", true);
  if (error) throw new Error(error.message);
  for (const b of buscas ?? []) {
    try {
      const out = await buscarCore(supabase, userId, {
        buscaId: b.id,
        termos: b.termos,
        ufs: b.ufs,
        valorMinimo: b.valor_minimo,
        valorMaximo: b.valor_maximo,
      });
      r.buscas++;
      r.novas += out.novas;
      r.falhas.push(...out.falhas);
    } catch (e) {
      r.falhas.push(`busca: ${(e as Error).message}`);
    }
  }

  // Agente 1 · triagem: analisa as novas com prazo mais próximo (e ainda com mais de 24 h).
  const limite = new Date(Date.now() + 24 * 36e5).toISOString();
  const { data: fila } = await supabase
    .from("radar_resultados")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "novo")
    .gt("data_fim_propostas", limite)
    .order("data_fim_propostas", { ascending: true })
    .limit(maxAnalises);
  for (const item of fila ?? []) {
    try {
      const out = await analisarCore(supabase, userId, { resultadoId: item.id });
      r.analisadas++;
      if (out.triagem?.cor === "verde") r.verdes++;
      if (out.triagem?.cor === "amarelo") r.amarelas++;
    } catch (e) {
      r.falhas.push(`análise: ${(e as Error).message}`);
    }
  }

  // Vermelhos do radar saem do site e não voltam nas próximas buscas.
  r.vermelhasExcluidas = await excluirVermelhas(supabase, userId);

  // Agente 2 · define nichos que faltam e prepara as cotações das verdes.
  await preencherNichos(supabase, userId);
  const { data: verdes } = await supabase
    .from("opportunities")
    .select("id, dispute_at")
    .eq("user_id", userId)
    .eq("triagem_ia", "verde")
    .is("archived_at", null)
    .neq("status", "nao_participar");
  for (const o of verdes ?? []) {
    if (o.dispute_at && new Date(o.dispute_at).getTime() < Date.now()) continue;
    const res = await cotarOportunidade(supabase, userId, o.id, origem);
    r.rascunhos += res.preparadas;
    r.enviadas += res.enviadas;
    r.falhas.push(...res.falhas);
  }

  await supabase
    .from("agentes_config")
    .upsert({ user_id: userId, ultima_execucao: new Date().toISOString() }, { onConflict: "user_id" });

  // Agente 3 · registra o resumo do ciclo.
  const { count: aguardandoEnvio } = await supabase
    .from("cotacoes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "rascunho");
  await supabase.from("agente_eventos").insert({
    user_id: userId,
    agente: "validador",
    acao: "rotina_diaria",
    descricao:
      `${origem}: ${r.buscas} buscas, ${r.novas} dispensas novas, ${r.analisadas} analisadas ` +
      `(${r.verdes} verdes, ${r.amarelas} amarelas), ${r.vermelhasExcluidas} vermelhas excluídas, ` +
      `${r.rascunhos} mensagens novas prontas. ${aguardandoEnvio ?? 0} mensagens aguardam seu envio.` +
      (r.falhas.length ? ` ${r.falhas.length} falhas.` : ""),
    detalhes: { ...r, aguardandoEnvio },
  });
  return r;
}

/**
 * Exclui as oportunidades vermelhas que o radar trouxe (nunca as cadastradas à mão)
 * e marca a dispensa como descartada, para a busca não trazê-la de novo.
 * Não mexe em oportunidade que já tenha cotação enviada ou respondida.
 */
export async function excluirVermelhas(supabase: Db, userId: string) {
  const { data: vermelhas } = await supabase
    .from("opportunities")
    .select("id, number, agency, pncp_id")
    .eq("user_id", userId)
    .eq("origem", "radar_pncp")
    .eq("triagem_ia", "vermelho");
  let excluidas = 0;
  for (const o of vermelhas ?? []) {
    const { count } = await supabase
      .from("cotacoes")
      .select("id", { count: "exact", head: true })
      .eq("opportunity_id", o.id)
      .neq("status", "rascunho");
    if (count) continue;
    if (o.pncp_id)
      await supabase
        .from("radar_resultados")
        .update({ status: "descartado" })
        .eq("user_id", userId)
        .eq("numero_controle_pncp", o.pncp_id);
    const { error } = await supabase.from("opportunities").delete().eq("id", o.id);
    if (error) continue;
    excluidas++;
    await supabase.from("agente_eventos").insert({
      user_id: userId,
      agente: "radar",
      acao: "excluiu_vermelha",
      descricao: `Excluiu a dispensa ${o.number} (${o.agency}) por estar vermelha.`,
      detalhes: { pncp: o.pncp_id },
    });
  }
  return excluidas;
}
