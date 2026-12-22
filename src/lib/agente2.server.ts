// Agente 2 no servidor: acha o nicho, escolhe fornecedores, prepara e (nas verdes, com a API configurada) envia as cotações.
import type { Db } from "@/lib/agentes-core.server";
import {
  buildQuoteMessage,
  quoteTemplateParams,
  rankSuppliers,
  renderTemplate,
  whatsappNumber,
} from "@/lib/agentes";
import { ehDispensa, modalidadeDe } from "@/lib/modalidades";
import { inferirNichoPorTexto } from "@/lib/nichos";
import {
  buscaInternetConfigurada,
  buscarFornecedoresNaInternet,
} from "@/lib/fornecedores-internet.server";
import { enviarTemplate, whatsappConfig } from "@/lib/whatsapp.server";

export const MAX_FORNECEDORES_POR_DISPENSA = 5;

async function carregarCatalogo(supabase: Db, userId: string) {
  const [niches, subniches, micros] = await Promise.all([
    supabase.from("nichos").select("id, nome").eq("user_id", userId),
    supabase.from("subnichos").select("id, nicho_id, nome").eq("user_id", userId),
    supabase.from("micro_nichos").select("id, subnicho_id, nome").eq("user_id", userId),
  ]);
  return { niches: niches.data ?? [], subniches: subniches.data ?? [], micros: micros.data ?? [] };
}

/**
 * Pede à IA para escolher um nicho da lista. Se nenhum servir (ou a lista estiver vazia),
 * a IA sugere um nome curto de nicho novo, que é criado. Devolve o id ou null.
 */
async function nichoPorIA(
  supabase: Db,
  userId: string,
  texto: string,
  cat: Awaited<ReturnType<typeof carregarCatalogo>>,
) {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) return null;
  const opcoes = cat.niches.map((n) => ({
    nicho: n.nome,
    subnichos: cat.subniches.filter((s) => s.nicho_id === n.id).map((s) => s.nome),
  }));
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "google/gemini-3.7-flash",
      messages: [
        {
          role: "system",
          content:
            'Classifique a compra pública em um dos nichos de revenda da lista. Responda SOMENTE com JSON {"nicho":"nome exato ou vazio","subnicho":"nome exato ou vazio","novo_nicho":"nome curto ou vazio"}. ' +
            'Se nenhum nicho da lista servir, deixe "nicho" vazio e sugira em "novo_nicho" um nome curto e genérico de segmento (1 a 3 palavras, ex.: "Informática", "Material de construção", "Artigos esportivos").',
        },
        {
          role: "user",
          content: `Nichos: ${JSON.stringify(opcoes)}\n\nCompra: ${texto.slice(0, 4000)}`,
        },
      ],
    }),
  }).catch(() => null);
  if (!response?.ok) return null;
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = (payload.choices?.[0]?.message?.content ?? "").replace(/```json|```/gi, "");
  try {
    const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as {
      nicho?: string;
      subnicho?: string;
      novo_nicho?: string;
    };
    const igual = (a: string, b: string | undefined) =>
      a.trim().toLowerCase() === (b ?? "").trim().toLowerCase();
    let n = cat.niches.find((x) => igual(x.nome, parsed.nicho));
    // Nicho novo sugerido: reaproveita se já existir com o mesmo nome, senão cria.
    const novo = (parsed.novo_nicho ?? "").trim().slice(0, 60);
    if (!n && novo.length >= 3) {
      n = cat.niches.find((x) => igual(x.nome, novo));
      if (!n) {
        const { data: criado } = await supabase
          .from("nichos")
          .insert({ user_id: userId, nome: novo })
          .select("id, nome")
          .single();
        if (criado) {
          cat.niches.push(criado);
          n = criado;
        }
      }
    }
    if (!n) return null;
    const nichoId = n.id;
    const s = cat.subniches.find((x) => x.nicho_id === nichoId && igual(x.nome, parsed.subnicho));
    return { nicho_id: nichoId, subnicho_id: s?.id ?? null };
  } catch {
    return null;
  }
}

/** Define o nicho das oportunidades dos agentes que estão sem nicho. */
export async function preencherNichos(supabase: Db, userId: string, opportunityIds?: string[]) {
  let query = supabase
    .from("opportunities")
    .select("id, number, notes, modalidade_id")
    .eq("user_id", userId)
    .not("triagem_ia", "is", null)
    .is("nicho_id", null)
    .is("archived_at", null);
  if (opportunityIds?.length) query = query.in("id", opportunityIds);
  const { data: opps } = await query;
  if (!opps?.length) return { preenchidas: 0, semNicho: 0 };
  const cat = await carregarCatalogo(supabase, userId);
  let preenchidas = 0;
  for (const o of opps) {
    // 1) nicho da busca que encontrou a dispensa
    const { data: res } = await supabase
      .from("radar_resultados")
      .select("busca_id, titulo, objeto, termo_encontrado")
      .eq("opportunity_id", o.id)
      .maybeSingle();
    let escolha: { nicho_id: string; subnicho_id: string | null } | null = null;
    if (res?.busca_id) {
      const { data: busca } = await supabase
        .from("radar_buscas")
        .select("nicho_id")
        .eq("id", res.busca_id)
        .maybeSingle();
      if (busca?.nicho_id) escolha = { nicho_id: busca.nicho_id, subnicho_id: null };
    }
    // 2) nomes dos nichos que aparecem no objeto/itens; 3) IA
    if (!escolha) {
      const { data: items } = await supabase
        .from("opportunity_items")
        .select("description")
        .eq("opportunity_id", o.id);
      const texto = [
        res?.objeto,
        res?.titulo,
        res?.termo_encontrado,
        ...(items ?? []).map((i) => i.description),
      ]
        .filter(Boolean)
        .join(" \n ");
      escolha = inferirNichoPorTexto(texto, cat) ?? (await nichoPorIA(supabase, userId, texto, cat));
    }
    if (!escolha) continue;
    const { error } = await supabase
      .from("opportunities")
      .update({
        nicho_id: escolha.nicho_id,
        subnicho_id: escolha.subnicho_id,
        micro_nicho_id: null,
      })
      .eq("id", o.id);
    if (error) continue;
    preenchidas++;
    const nome = cat.niches.find((n) => n.id === escolha?.nicho_id)?.nome ?? "";
    await supabase.from("agente_eventos").insert({
      user_id: userId,
      agente: "fornecedores",
      acao: "nicho_definido",
      descricao: `Definiu o nicho "${nome}" em: ${modalidadeDe(o.modalidade_id).minusculo} ${o.number}.`,
      opportunity_id: o.id,
    });
  }
  return { preenchidas, semNicho: opps.length - preenchidas };
}

export interface ResultadoCotacao {
  preparadas: number;
  enviadas: number;
  falhas: string[];
  aviso: string | null;
  encontradosInternet?: number;
}

/**
 * Escolhe os melhores fornecedores do nicho, prepara as mensagens e, se a oportunidade é verde e a API
 * do WhatsApp está configurada, envia sozinho. Amarelas e vermelhas ficam como rascunho para o clique.
 */
export async function cotarOportunidade(
  supabase: Db,
  userId: string,
  opportunityId: string,
  origem: string,
): Promise<ResultadoCotacao> {
  const out: ResultadoCotacao = { preparadas: 0, enviadas: 0, falhas: [], aviso: null };
  await preencherNichos(supabase, userId, [opportunityId]);
  const [
    { data: o },
    { data: suppliers },
    { data: links },
    { data: cotacoes },
    { data: items },
    { data: profile },
  ] = await Promise.all([
    supabase
      .from("opportunities")
      .select("*")
      .eq("id", opportunityId)
      .eq("user_id", userId)
      .single(),
    supabase.from("suppliers").select("*").eq("user_id", userId),
    supabase.from("fornecedores_nichos").select("*"),
    supabase.from("cotacoes").select("*").eq("opportunity_id", opportunityId),
    supabase
      .from("opportunity_items")
      .select("*")
      .eq("opportunity_id", opportunityId)
      .order("created_at"),
    supabase.from("profiles").select("company").eq("id", userId).maybeSingle(),
  ]);
  if (!o) return { ...out, aviso: "Oportunidade não encontrada." };
  if (o.dispute_at && new Date(o.dispute_at).getTime() < Date.now())
    return { ...out, aviso: "O prazo de propostas já encerrou." };
  let own = suppliers ?? [];
  const ownLinks = (links ?? []).filter((l) => own.some((s) => s.id === l.fornecedor_id));
  // 1) Fornecedores do nicho que já estão na base (quem já mandou orçamento antes vem primeiro).
  const comTelefone: Array<{ supplier: (typeof own)[number]; phone: string | null }> = (
    o.nicho_id ? rankSuppliers(o, own, ownLinks) : []
  ).filter((x) => x.phone);

  // 2) Se faltar, procura na internet pelo produto da dispensa (uma vez por dispensa).
  const internet = buscaInternetConfigurada();
  if (comTelefone.length < MAX_FORNECEDORES_POR_DISPENSA && internet) {
    const { data: buscaAnterior } = await supabase
      .from("agente_eventos")
      .select("detalhes")
      .eq("opportunity_id", o.id)
      .eq("acao", "busca_internet")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    let ids = ((buscaAnterior?.detalhes as { cadastrados?: string[] } | null)?.cadastrados ??
      []) as string[];
    if (!buscaAnterior) {
      const r = await buscarFornecedoresNaInternet(supabase, userId, o, items ?? []);
      ids = r.cadastrados;
      out.encontradosInternet = r.cadastrados.length;
      out.falhas.push(...r.falhas);
      const { data: atualizados } = await supabase
        .from("suppliers")
        .select("*")
        .eq("user_id", userId);
      own = atualizados ?? own;
    }
    for (const id of ids) {
      const s = own.find((x) => x.id === id);
      if (s && !comTelefone.some((x) => x.supplier.id === id))
        comTelefone.push({ supplier: s, phone: whatsappNumber(s.whatsapp) });
    }
  }
  if (!comTelefone.length) {
    return {
      ...out,
      aviso: internet
        ? "Não achei fornecedores com WhatsApp para este produto, nem na base nem na internet."
        : o.nicho_id
          ? "Ainda não há fornecedores com WhatsApp neste nicho. A busca na internet é feita pela rotina diária no seu navegador (ou cadastre fornecedores no nicho e clique de novo)."
          : "Não consegui definir o nicho desta dispensa. Escolha ou crie o nicho abaixo; a busca na internet é feita pela rotina diária no seu navegador.",
    };
  }

  const wa = whatsappConfig();
  // O modelo aprovado na Meta fala em "dispensa eletrônica": nas outras modalidades, só rascunho.
  const automatico = !!wa && o.triagem_ia === "verde" && ehDispensa(o.modalidade_id);
  const empresa = profile?.company ?? null;
  const existentes = cotacoes ?? [];
  const vagas = Math.max(0, MAX_FORNECEDORES_POR_DISPENSA - existentes.length);
  const novos = comTelefone
    .filter((x) => !existentes.some((c) => c.supplier_id === x.supplier.id))
    .slice(0, vagas);

  if (novos.length) {
    const rows = novos.map((x) => {
      const params = quoteTemplateParams({
        opportunity: o,
        items: items ?? [],
        supplier: x.supplier,
        empresa,
      });
      return {
        user_id: userId,
        opportunity_id: o.id,
        supplier_id: x.supplier.id,
        envio_automatico: automatico,
        mensagem: automatico
          ? renderTemplate(params)
          : buildQuoteMessage({
              opportunity: o,
              items: items ?? [],
              supplier: x.supplier,
              empresa,
            }),
      };
    });
    const { error } = await supabase
      .from("cotacoes")
      .upsert(rows, { onConflict: "opportunity_id,supplier_id", ignoreDuplicates: true });
    if (error) return { ...out, falhas: [error.message] };
    out.preparadas = rows.length;
    if (o.status === "analise" || o.status === "nova")
      await supabase.from("opportunities").update({ status: "cotando" }).eq("id", o.id);
    await supabase.from("agente_eventos").insert({
      user_id: userId,
      agente: "fornecedores",
      acao: "mensagens_preparadas",
      descricao: `${origem}: escolheu ${rows.length} fornecedores para cotar: ${modalidadeDe(o.modalidade_id).minusculo} ${o.number}${automatico ? " (envio automático)" : ", aguardando seu envio"}.`,
      opportunity_id: o.id,
      detalhes: { fornecedores: novos.map((x) => x.supplier.legal_name) },
    });
  }

  if (!automatico) {
    if (!wa && o.triagem_ia === "verde")
      out.aviso =
        "Mensagens prontas. O envio automático só liga quando a API do WhatsApp estiver configurada.";
    return out;
  }

  const { data: pendentes } = await supabase
    .from("cotacoes")
    .select("*")
    .eq("opportunity_id", o.id)
    .eq("status", "rascunho")
    .eq("envio_automatico", true);
  for (const c of pendentes ?? []) {
    const s = own.find((x) => x.id === c.supplier_id);
    const phone = whatsappNumber(s?.whatsapp || s?.telefone);
    if (!s || !phone || !wa) continue;
    const params = quoteTemplateParams({
      opportunity: o,
      items: items ?? [],
      supplier: s,
      empresa,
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
      out.enviadas++;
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
      out.falhas.push(`${s.legal_name}: ${msg}`);
      await supabase.from("cotacoes").update({ erro_envio: msg }).eq("id", c.id);
    }
  }
  return out;
}
