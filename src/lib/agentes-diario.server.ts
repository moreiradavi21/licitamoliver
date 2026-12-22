// Radar automático dos agentes, em rodadas curtas ("passos").
// Cada passo faz pouco trabalho (cabe no limite de tempo do servidor) e é chamado:
// - pelo job agendado (rota /api/public/agentes-diario), a cada poucos minutos;
// - pela própria página Agentes, enquanto ela estiver aberta com o radar ligado.
// Só trabalha para quem ligou o radar, das 8h às 16h (Manaus).
//
// Regras do Davi (22/12):
// - vermelhas vão para "Descartadas" e, passado um dia útil, saem do sistema;
// - amarelas ficam em "Incluídas" no máximo 2 dias e depois saem;
// - verdes vão para o agente 3 (Fornecedores), que deixa as mensagens prontas;
// - dispensas novas de dias anteriores que não foram analisadas saem da lista.
//
// As duas últimas regras são de dispensas, que têm prazo de dias. Pregões, concorrências e o que
// veio de busca sem análise automática ficam na lista até o fim do prazo de propostas.
// O que sai fica só como registro oculto, para a busca não trazer de novo.
import { analisarCore, buscarCore, type Db } from "@/lib/agentes-core.server";
import { buscarSchema } from "@/lib/agentes-schemas";
import { DISPENSA, ehDispensa } from "@/lib/modalidades";
import { cotarOportunidade, preencherNichos } from "@/lib/agente2.server";

export const HORA_INICIO = 8;
export const HORA_FIM = 16;
/** Intervalo mínimo entre duas execuções da mesma busca por nicho. */
const INTERVALO_BUSCA_MIN = 20;
/** Tentativas de análise automática antes de deixar a dispensa para análise manual. */
const MAX_TENTATIVAS = 3;

const fmtData = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Manaus",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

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

/** Data (AAAA-MM-DD) em Manaus. */
export const dataManaus = (d: Date | string) => fmtData.format(new Date(d));

function somarDias(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Próximo dia útil (segunda a sexta) depois da data. */
export function proximoDiaUtil(data: string) {
  let d = somarDias(data, 1);
  while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) d = somarDias(d, 1);
  return d;
}

/** Vermelha descartada sai do sistema depois de passado um dia útil inteiro. */
export const vermelhaVenceu = (descartadoEm: string, agora = new Date()) =>
  dataManaus(agora) > proximoDiaUtil(dataManaus(descartadoEm));

/** Amarela fica no máximo 2 dias (o dia em que entrou e o seguinte). */
export const amarelaVenceu = (incluidaEm: string, agora = new Date()) =>
  dataManaus(agora) >= somarDias(dataManaus(incluidaEm), 2);

export interface ResumoPasso {
  userId: string;
  buscou: string | null;
  novas: number;
  analisadas: number;
  verdes: number;
  amarelas: number;
  vermelhas: number;
  rascunhos: number;
  removidas: number;
  pendentes: number;
  falhas: string[];
}

/** Job agendado: um passo para cada usuário com o radar automático ligado. */
export async function rodarRadarAutomatico(supabase: Db, agora = new Date()) {
  if (!dentroDoHorario(agora)) return { foraDoHorario: true, resumos: [] as ResumoPasso[] };
  const { data: configs, error } = await supabase
    .from("agentes_config")
    .select("user_id")
    .eq("radar_automatico", true);
  if (error) throw new Error(error.message);
  const resumos: ResumoPasso[] = [];
  for (const c of configs ?? []) {
    try {
      resumos.push(await rodarPasso(supabase, c.user_id, { orcamentoMs: 25_000, maxAnalises: 1, contarAntes: false }));
    } catch (e) {
      console.error(`[agentes] passo falhou para ${c.user_id}:`, e);
    }
  }
  return { foraDoHorario: false, resumos };
}

/**
 * Um passo curto: limpeza, depois UMA busca por nicho (a mais atrasada, se passou do
 * intervalo), a análise de algumas dispensas novas (agente 2) e o agente 3 nas verdes.
 * Para de começar trabalho novo quando o orçamento de tempo acaba.
 */
export async function rodarPasso(
  supabase: Db,
  userId: string,
  opts: { orcamentoMs: number; maxAnalises: number; buscar?: boolean; contarAntes?: boolean },
): Promise<ResumoPasso> {
  const inicio = Date.now();
  const temTempo = (reserva = 0) => Date.now() - inicio + reserva < opts.orcamentoMs;
  const r: ResumoPasso = {
    userId,
    buscou: null,
    novas: 0,
    analisadas: 0,
    verdes: 0,
    amarelas: 0,
    vermelhas: 0,
    rascunhos: 0,
    removidas: 0,
    pendentes: 0,
    falhas: [],
  };

  r.removidas = await limpar(supabase, userId);
  await descartarVermelhas(supabase, userId);

  // Agente 1 · busca: a busca ativa mais atrasada, se já passou do intervalo.
  const buscar = opts.buscar ?? true;
  const limiteBusca = new Date(Date.now() - INTERVALO_BUSCA_MIN * 6e4).toISOString();
  const maisAtrasada = async (analiseAutomatica: boolean) => {
    const { data: atrasadas } = await supabase
      .from("radar_buscas")
      .select("*")
      .eq("user_id", userId)
      .eq("ativo", true)
      .eq("analise_automatica", analiseAutomatica)
      .or(`ultima_execucao.is.null,ultima_execucao.lt.${limiteBusca}`)
      .order("ultima_execucao", { ascending: true, nullsFirst: true })
      .limit(1);
    return atrasadas?.[0];
  };
  // Alterna a cada 10 minutos entre os dois tipos, para as buscas grandes (sem análise
  // automática) não segurarem as que alimentam o agente 2.
  const vezAutomatica = Math.floor(Date.now() / 6e5) % 2 === 0;
  const busca = buscar
    ? ((await maisAtrasada(vezAutomatica)) ?? (await maisAtrasada(!vezAutomatica)))
    : undefined;
  if (busca) {
    try {
      const entrada = buscarSchema.parse({
        buscaId: busca.id,
        termos: busca.termos,
        ufs: busca.ufs,
        valorMinimo: busca.valor_minimo,
        valorMaximo: busca.valor_maximo,
        modalidades: busca.modalidades,
        excluir: busca.excluir,
        soMateriais: busca.so_materiais,
        analiseAutomatica: busca.analise_automatica,
        inicio: busca.proximo_passo,
      });
      const out = await buscarCore(
        supabase,
        userId,
        entrada,
        Math.min(15_000, opts.orcamentoMs / 3),
      );
      r.buscou = busca.nome;
      r.novas = out.novas;
      r.falhas.push(...out.falhas);
    } catch (e) {
      r.falhas.push(`busca ${busca.nome}: ${(e as Error).message}`);
    }
  }

  // Agente 2 · Análise: analisa as novas, a de prazo mais próximo primeiro.
  const limite = new Date().toISOString();
  // Quem já falhou 3 vezes sai da fila automática (uma dispensa presa não segura as outras).
  const { data: fila, count } = await supabase
    .from("radar_resultados")
    .select("id, tentativas", { count: "exact" })
    .eq("user_id", userId)
    .eq("status", "novo")
    .eq("oculto", false)
    .eq("analise_automatica", true)
    .lt("tentativas", MAX_TENTATIVAS)
    .gt("data_fim_propostas", limite)
    .order("tentativas", { ascending: true })
    .order("data_fim_propostas", { ascending: true })
    .limit(opts.maxAnalises);
  r.pendentes = count ?? 0;
  for (const [i, item] of (fila ?? []).entries()) {
    // A primeira análise do passo sempre roda; as demais só se ainda houver tempo.
    if (i > 0 && !temTempo(50_000)) break;
    // Na página, conta a tentativa antes: se a chamada travar e for cortada, ela ainda conta.
    // No job agendado o servidor pode cortar a rodada por tempo; aí só conta erro de verdade.
    const contarAntes = opts.contarAntes ?? true;
    if (contarAntes)
      await supabase
        .from("radar_resultados")
        .update({ tentativas: item.tentativas + 1 })
        .eq("id", item.id);
    try {
      const out = await analisarCore(supabase, userId, { resultadoId: item.id });
      r.analisadas++;
      r.pendentes--;
      if (out.triagem?.cor === "verde") r.verdes++;
      if (out.triagem?.cor === "amarelo") r.amarelas++;
      if (out.triagem?.cor === "vermelho") r.vermelhas++;
    } catch (e) {
      const msg = (e as Error).name === "TimeoutError" ? "PNCP ou IA não responderam a tempo" : (e as Error).message;
      r.falhas.push(`análise: ${msg}`);
      await supabase
        .from("radar_resultados")
        .update({ ultimo_erro: msg, ...(contarAntes ? {} : { tentativas: item.tentativas + 1 }) })
        .eq("id", item.id);
    }
  }
  if (r.vermelhas) await descartarVermelhas(supabase, userId);

  // Agente 3 · Fornecedores: prepara as cotações das verdes que ainda não têm nenhuma.
  if (temTempo(5000)) {
    await preencherNichos(supabase, userId);
    const { data: verdes } = await supabase
      .from("opportunities")
      .select("id, dispute_at, cotacoes(id)")
      .eq("user_id", userId)
      .eq("triagem_ia", "verde")
      .is("archived_at", null)
      .neq("status", "nao_participar");
    for (const o of verdes ?? []) {
      if (!temTempo(5000)) break;
      if ((o.cotacoes as unknown[] | null)?.length) continue;
      if (o.dispute_at && new Date(o.dispute_at).getTime() < Date.now()) continue;
      const res = await cotarOportunidade(supabase, userId, o.id, "Radar automático");
      r.rascunhos += res.preparadas;
      r.falhas.push(...res.falhas);
    }
  }

  await supabase
    .from("agentes_config")
    .upsert({ user_id: userId, ultima_execucao: new Date().toISOString() }, { onConflict: "user_id" });

  // Agente 4 · Validação: registra só os passos que mudaram algo.
  if (r.buscou || r.analisadas || r.rascunhos || r.removidas) {
    await supabase.from("agente_eventos").insert({
      user_id: userId,
      agente: "validador",
      acao: "rotina_diaria",
      descricao:
        `Radar automático: ` +
        [
          r.buscou && `buscou "${r.buscou}" (${r.novas} novas)`,
          r.analisadas &&
            `analisou ${r.analisadas} (${r.verdes} verdes, ${r.amarelas} amarelas, ${r.vermelhas} vermelhas)`,
          r.rascunhos && `${r.rascunhos} mensagens prontas`,
          r.removidas && `${r.removidas} removidas pela limpeza`,
        ]
          .filter(Boolean)
          .join(", ") +
        `. Faltam ${r.pendentes} para analisar.` +
        (r.falhas.length ? ` ${r.falhas.length} falhas.` : ""),
      detalhes: { ...r },
    });
  }
  return r;
}

/** Vermelhas trazidas pelo radar vão para "Descartadas" (a oportunidade fica até a limpeza). */
export async function descartarVermelhas(supabase: Db, userId: string) {
  const { data: vermelhas } = await supabase
    .from("opportunities")
    .select("pncp_id")
    .eq("user_id", userId)
    .eq("origem", "radar_pncp")
    .eq("triagem_ia", "vermelho")
    .not("pncp_id", "is", null);
  const ids = (vermelhas ?? []).map((v) => v.pncp_id as string);
  if (!ids.length) return;
  await supabase
    .from("radar_resultados")
    .update({ status: "descartado", descartado_em: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("status", "importado")
    .in("numero_controle_pncp", ids);
}

async function temCotacaoEnviada(supabase: Db, opportunityId: string) {
  const { count } = await supabase
    .from("cotacoes")
    .select("id", { count: "exact", head: true })
    .eq("opportunity_id", opportunityId)
    .neq("status", "rascunho");
  return !!count;
}

/**
 * Limpeza: tira da lista as novas de dias anteriores, exclui as vermelhas descartadas há
 * mais de um dia útil e as amarelas com mais de 2 dias. Só mexe no que veio do radar e
 * ainda não foi trabalhado (sem cotação enviada; amarela ainda "em análise").
 */
export async function limpar(supabase: Db, userId: string, agora = new Date()) {
  const hoje = dataManaus(agora);
  let removidas = 0;

  // Novas de dias anteriores que ninguém analisou.
  const inicioHoje = new Date(`${hoje}T04:00:00Z`).toISOString(); // 00:00 em Manaus
  const { data: velhas } = await supabase
    .from("radar_resultados")
    .update({ status: "descartado", descartado_em: agora.toISOString(), oculto: true })
    .eq("user_id", userId)
    .eq("status", "novo")
    .eq("oculto", false)
    .eq("modalidade_id", DISPENSA)
    .eq("analise_automatica", true)
    .lt("created_at", inicioHoje)
    .select("id");
  removidas += velhas?.length ?? 0;

  // As demais novas saem quando o prazo de propostas termina.
  // (Duas atualizações porque a API do banco não aceita "or" em update.)
  const encerradas = () =>
    supabase
      .from("radar_resultados")
      .update({ status: "descartado", descartado_em: agora.toISOString(), oculto: true })
      .eq("user_id", userId)
      .eq("status", "novo")
      .eq("oculto", false)
      .lt("data_fim_propostas", agora.toISOString());
  for (const consulta of [
    encerradas().neq("modalidade_id", DISPENSA),
    encerradas().eq("analise_automatica", false),
  ]) {
    const { data: vencidas, error } = await consulta.select("id");
    if (error) throw new Error(error.message);
    removidas += vencidas?.length ?? 0;
  }

  // Resultados descartados (vermelhas ou descartadas à mão) com mais de um dia útil.
  const { data: descartadas } = await supabase
    .from("radar_resultados")
    .select("id, opportunity_id, descartado_em, updated_at")
    .eq("user_id", userId)
    .eq("status", "descartado")
    .eq("oculto", false);
  for (const d of descartadas ?? []) {
    if (!vermelhaVenceu(d.descartado_em ?? d.updated_at, agora)) continue;
    if (d.opportunity_id) {
      if (await temCotacaoEnviada(supabase, d.opportunity_id)) continue;
      await supabase
        .from("opportunities")
        .delete()
        .eq("id", d.opportunity_id)
        .eq("origem", "radar_pncp")
        .eq("triagem_ia", "vermelho");
    }
    await supabase.from("radar_resultados").update({ oculto: true }).eq("id", d.id);
    removidas++;
  }

  // Amarelas incluídas há 2 dias ou mais que continuam só "em análise".
  const { data: amarelas } = await supabase
    .from("opportunities")
    .select("id, created_at, pncp_id, number, agency, modalidade_id, dispute_at")
    .eq("user_id", userId)
    .eq("origem", "radar_pncp")
    .eq("triagem_ia", "amarelo")
    .eq("status", "analise");
  for (const o of amarelas ?? []) {
    const venceu = ehDispensa(o.modalidade_id)
      ? amarelaVenceu(o.created_at, agora)
      : !!o.dispute_at && new Date(o.dispute_at) < agora;
    if (!venceu) continue;
    if (await temCotacaoEnviada(supabase, o.id)) continue;
    if (o.pncp_id)
      await supabase
        .from("radar_resultados")
        .update({ status: "descartado", descartado_em: agora.toISOString(), oculto: true })
        .eq("user_id", userId)
        .eq("numero_controle_pncp", o.pncp_id);
    const { error } = await supabase.from("opportunities").delete().eq("id", o.id);
    if (!error) removidas++;
  }

  if (removidas)
    await supabase.from("agente_eventos").insert({
      user_id: userId,
      agente: "radar",
      acao: "limpeza",
      descricao: `Limpeza do radar: ${removidas} contratações saíram da lista (dispensas novas de dias anteriores, amarelas após 2 dias, vermelhas após um dia útil e as de prazo encerrado).`,
    });
  return removidas;
}
