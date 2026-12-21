// Rotina diária dos 3 agentes. Chamada pelo job agendado (rota /api/public/agentes-diario).
// Nunca envia mensagem a fornecedor: só deixa os rascunhos prontos para o usuário revisar e enviar.
import { analisarCore, buscarCore, type Db } from "@/lib/agentes-core.server";
import {
  buildQuoteMessage,
  quoteTemplateParams,
  rankSuppliers,
  renderTemplate,
  whatsappNumber,
} from "@/lib/agentes";
import { enviarTemplate, whatsappConfig } from "@/lib/whatsapp.server";
import type { Database } from "@/integrations/supabase/types";

const MAX_ANALISES_POR_DIA = 10;
const MAX_FORNECEDORES_POR_DISPENSA = 5;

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

  const wa = whatsappConfig();

  // Agente 2 · prepara rascunhos de cotação para as verdes que ainda não têm contato.
  const [
    { data: opps },
    { data: suppliers },
    { data: links },
    { data: cotacoes },
    { data: profile },
  ] = await Promise.all([
    supabase
      .from("opportunities")
      .select("*")
      .eq("user_id", userId)
      .eq("triagem_ia", "verde")
      .is("archived_at", null)
      .neq("status", "nao_participar"),
    supabase.from("suppliers").select("*").eq("user_id", userId),
    supabase.from("fornecedores_nichos").select("*"),
    supabase.from("cotacoes").select("opportunity_id").eq("user_id", userId),
    supabase.from("profiles").select("company").eq("id", userId).maybeSingle(),
  ]);
  const comContato = new Set((cotacoes ?? []).map((c) => c.opportunity_id));
  const ownSuppliers = suppliers ?? [];
  const ownLinks = (links ?? []).filter((l) => ownSuppliers.some((s) => s.id === l.fornecedor_id));
  for (const o of (opps ?? []).filter((x) => !comContato.has(x.id))) {
    if (o.dispute_at && new Date(o.dispute_at).getTime() < Date.now()) continue;
    const escolhidos = rankSuppliers(o, ownSuppliers, ownLinks)
      .filter((x) => x.phone)
      .slice(0, MAX_FORNECEDORES_POR_DISPENSA);
    if (!escolhidos.length) continue;
    const { data: items } = await supabase
      .from("opportunity_items")
      .select("*")
      .eq("opportunity_id", o.id)
      .order("created_at");
    const rows = escolhidos.map((x) => ({
      user_id: userId,
      opportunity_id: o.id,
      supplier_id: x.supplier.id,
      // Com a API configurada, a mensagem é o modelo aprovado na Meta e sai sozinha (só verdes).
      envio_automatico: !!wa,
      mensagem: wa
        ? renderTemplate(
            quoteTemplateParams({
              opportunity: o,
              items: items ?? [],
              supplier: x.supplier,
              empresa: profile?.company ?? null,
            }),
          )
        : buildQuoteMessage({
            opportunity: o,
            items: items ?? [],
            supplier: x.supplier,
            empresa: profile?.company ?? null,
          }),
    }));
    const { error } = await supabase
      .from("cotacoes")
      .upsert(rows, { onConflict: "opportunity_id,supplier_id", ignoreDuplicates: true });
    if (error) {
      r.falhas.push(`cotação: ${error.message}`);
      continue;
    }
    r.rascunhos += rows.length;
    if (o.status === "analise" || o.status === "nova")
      await supabase.from("opportunities").update({ status: "cotando" }).eq("id", o.id);
    await supabase.from("agente_eventos").insert({
      user_id: userId,
      agente: "fornecedores",
      acao: "mensagens_preparadas",
      descricao: wa
        ? `Rotina diária: escolheu ${rows.length} fornecedores para cotar a dispensa verde ${o.number}.`
        : `Rotina diária: preparou ${rows.length} pedidos de cotação para a dispensa ${o.number}. Aguardando sua revisão para enviar.`,
      opportunity_id: o.id,
      detalhes: { fornecedores: escolhidos.map((x) => x.supplier.legal_name) },
    });
  }

  // Agente 2 · envio automático pela API oficial: só cotações marcadas como automáticas de oportunidades verdes.
  if (wa) {
    const { data: pendentes } = await supabase
      .from("cotacoes")
      .select("*")
      .eq("user_id", userId)
      .eq("status", "rascunho")
      .eq("envio_automatico", true);
    for (const c of pendentes ?? []) {
      const o = (opps ?? []).find((x) => x.id === c.opportunity_id);
      const s = ownSuppliers.find((x) => x.id === c.supplier_id);
      const phone = whatsappNumber(s?.whatsapp || s?.telefone);
      if (!o || o.triagem_ia !== "verde" || !s || !phone) continue;
      if (o.dispute_at && new Date(o.dispute_at).getTime() < Date.now()) continue;
      const { data: items } = await supabase
        .from("opportunity_items")
        .select("*")
        .eq("opportunity_id", o.id)
        .order("created_at");
      const params = quoteTemplateParams({
        opportunity: o,
        items: items ?? [],
        supplier: s,
        empresa: profile?.company ?? null,
      });
      try {
        const id = await enviarTemplate(wa, phone, params);
        await supabase
          .from("cotacoes")
          .update({
            status: "enviada",
            enviada_em: new Date().toISOString(),
            wa_message_id: id,
            erro_envio: null,
            mensagem: renderTemplate(params),
          })
          .eq("id", c.id);
        r.enviadas++;
        await supabase.from("agente_eventos").insert({
          user_id: userId,
          agente: "fornecedores",
          acao: "contato",
          descricao: `Enviou automaticamente pelo WhatsApp o pedido de cotação para ${s.legal_name} (dispensa verde ${o.number}).`,
          opportunity_id: o.id,
          detalhes: { supplier_id: s.id, wa_message_id: id, automatico: true },
        });
      } catch (e) {
        const msg = (e as Error).message;
        r.falhas.push(`envio ${s.legal_name}: ${msg}`);
        await supabase.from("cotacoes").update({ erro_envio: msg }).eq("id", c.id);
      }
    }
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
