// Rotina diária dos 3 agentes. Chamada pelo job agendado (rota /api/public/agentes-diario).
// Nunca envia mensagem a fornecedor: só deixa os rascunhos prontos para o usuário revisar e enviar.
import { analisarCore, buscarCore, type Db } from "@/lib/agentes-core.server";
import { cotarOportunidade, preencherNichos } from "@/lib/agente2.server";
import type { Database } from "@/integrations/supabase/types";

const MAX_ANALISES_POR_DIA = 10;

interface ResumoUsuario {
  userId: string;
  buscas: number;
  novas: number;
  analisadas: number;
  verdes: number;
  rascunhos: number;
  enviadas: number;
  falhas: string[];
}

export async function rodarRotinaDiaria(supabase: Db) {
  const { data: buscas, error } = await supabase.from("radar_buscas").select("*").eq("ativo", true);
  if (error) throw new Error(error.message);
  const porUsuario = new Map<string, typeof buscas>();
  for (const b of buscas ?? [])
    porUsuario.set(b.user_id, [...(porUsuario.get(b.user_id) ?? []), b]);

  const resumos: ResumoUsuario[] = [];
  for (const [userId, lista] of porUsuario) {
    resumos.push(await rodarParaUsuario(supabase, userId, lista));
  }
  return resumos;
}

async function rodarParaUsuario(
  supabase: Db,
  userId: string,
  buscas: Database["public"]["Tables"]["radar_buscas"]["Row"][],
): Promise<ResumoUsuario> {
  const r: ResumoUsuario = {
    userId,
    buscas: 0,
    novas: 0,
    analisadas: 0,
    verdes: 0,
    rascunhos: 0,
    enviadas: 0,
    falhas: [],
  };

  // Agente 1 · busca: roda todas as buscas ativas.
  for (const b of buscas) {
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
    .limit(MAX_ANALISES_POR_DIA);
  for (const item of fila ?? []) {
    try {
      const out = await analisarCore(supabase, userId, { resultadoId: item.id });
      r.analisadas++;
      if (out.triagem?.cor === "verde") r.verdes++;
    } catch (e) {
      r.falhas.push(`análise: ${(e as Error).message}`);
    }
  }

  // Agente 2 · define nichos que faltam e cota as verdes (envio automático só com a API configurada).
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
    const res = await cotarOportunidade(supabase, userId, o.id, "Rotina diária");
    r.rascunhos += res.preparadas;
    r.enviadas += res.enviadas;
    r.falhas.push(...res.falhas);
  }

  // Agente 3 · registra o resumo do dia.
  const { count: semResposta } = await supabase
    .from("cotacoes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "enviada")
    .lt("enviada_em", new Date(Date.now() - 24 * 36e5).toISOString());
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
      `Rotina diária: ${r.buscas} buscas, ${r.novas} dispensas novas, ${r.analisadas} analisadas (${r.verdes} verdes), ` +
      `${r.rascunhos} mensagens novas prontas, ${r.enviadas} enviadas automaticamente. ${aguardandoEnvio ?? 0} mensagens aguardam seu envio e ` +
      `${semResposta ?? 0} fornecedores estão sem resposta há mais de 24 h.` +
      (r.falhas.length ? ` ${r.falhas.length} falhas.` : ""),
    detalhes: { ...r, aguardandoEnvio, semResposta },
  });
  return r;
}
