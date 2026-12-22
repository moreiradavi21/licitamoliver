// Regras compartilhadas dos agentes 2 (fornecedores) e 3 (validação). Roda no navegador.
import type { Database } from "@/integrations/supabase/types";
import { brl, dateTimeBR, pct } from "@/lib/domain";
import { modalidadeDe } from "@/lib/modalidades";

type T = Database["public"]["Tables"];
export type Opportunity = T["opportunities"]["Row"];
export type OppItem = T["opportunity_items"]["Row"];
export type Supplier = T["suppliers"]["Row"];
export type SupplierNiche = T["fornecedores_nichos"]["Row"];
export type Cotacao = T["cotacoes"]["Row"];
export type CotacaoItem = T["cotacao_itens"]["Row"];
export type AgentEvent = T["agente_eventos"]["Row"];
export type RadarResultado = T["radar_resultados"]["Row"];
export type RadarBusca = T["radar_buscas"]["Row"];

export const COTACAO_STATUS: Record<string, { label: string; className: string }> = {
  rascunho: { label: "Rascunho", className: "bg-muted text-muted-foreground" },
  enviada: { label: "Enviada", className: "bg-info/15 text-info" },
  respondida: { label: "Respondida", className: "bg-success/15 text-success" },
  sem_resposta: { label: "Sem resposta", className: "bg-warning/15 text-warning" },
  recusada: { label: "Recusou", className: "bg-destructive/15 text-destructive" },
};

export const AGENTES = {
  radar: { nome: "Agente 1 · Radar PNCP", curto: "Radar" },
  analise: { nome: "Agente 2 · Análise", curto: "Análise" },
  fornecedores: { nome: "Agente 3 · Fornecedores", curto: "Fornecedores" },
  validador: { nome: "Agente 4 · Validação", curto: "Validação" },
  resgate: { nome: "Agente 5 · Resgate de buscas", curto: "Resgate" },
} as const;

/** Só dígitos, com DDI 55 quando faltar. */
export function whatsappNumber(raw: string | null | undefined) {
  const digits = (raw ?? "").replace(/\D+/g, "");
  if (digits.length < 10) return null;
  return digits.startsWith("55") && digits.length >= 12 ? digits : `55${digits}`;
}

export const whatsappLink = (phone: string, text: string) =>
  `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;

const fmtQty = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Mensagem de pedido de cotação montada a partir dos dados do edital. */
export function buildQuoteMessage(opts: {
  opportunity: Opportunity;
  items: OppItem[];
  supplier: Supplier;
  empresa?: string | null;
}) {
  const { opportunity: o, items, supplier: s } = opts;
  const contato = s.vendedor || s.contact_name;
  const prazoProposta = o.dispute_at ? new Date(new Date(o.dispute_at).getTime() - 24 * 36e5) : null;
  const linhas = items.map((item, i) => `${i + 1}) ${item.description.replace(/^Item \d+ · /, "")} · Qtd: ${fmtQty(Number(item.quantity))}`);
  return [
    `Olá${contato ? `, ${contato}` : ""}! Tudo bem?${opts.empresa ? ` Aqui é da ${opts.empresa}.` : ""}`,
    `Estou cotando para ${o.modalidade_id === "6" ? "um" : "uma"} ${modalidadeDe(o.modalidade_id).nome.toLowerCase()}${o.agency ? ` do órgão ${o.agency}` : ""}${o.delivery_place ? `, com entrega em ${o.delivery_place}` : ""}. Você consegue me passar preço para os itens abaixo?`,
    "",
    ...linhas,
    "",
    "Preciso de:",
    "• preço unitário de cada item (e marca/modelo)",
    `• frete até ${o.delivery_place || "o local de entrega"}`,
    `• prazo de entrega${o.delivery_days ? ` (o órgão exige até ${o.delivery_days} dias)` : ""}`,
    "• se emite nota fiscal e a validade da proposta",
    "",
    prazoProposta && prazoProposta.getTime() > Date.now()
      ? `Se puder me responder até ${prazoProposta.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}, agradeço!`
      : "Se puder me responder hoje, agradeço!",
  ].join("\n");
}

/** Fornecedores do nicho da oportunidade, do mais indicado para o menos indicado. */
export function rankSuppliers(opportunity: Opportunity, suppliers: Supplier[], links: SupplierNiche[]) {
  return suppliers
    .map((s) => {
      const own = links.filter((l) => l.fornecedor_id === s.id);
      const nicho = opportunity.nicho_id ? own.some((l) => l.nicho_id === opportunity.nicho_id) : false;
      const sub = opportunity.subnicho_id ? own.some((l) => l.subnicho_id === opportunity.subnicho_id) : false;
      const score =
        (sub ? 6 : 0) +
        s.rating_price * 2 +
        s.rating_response +
        s.rating_deadline +
        (s.trust_level === "confiavel" ? 3 : 0) +
        (s.vende_sob_demanda === "sim" ? 1 : 0) +
        (s.delivers_to_agency ? 1 : 0) +
        (s.issues_invoice ? 1 : 0);
      return { supplier: s, nicho, sub, score, phone: whatsappNumber(s.whatsapp || s.telefone) };
    })
    .filter((r) => r.nicho && r.supplier.trust_level !== "evitar")
    .sort((a, b) => b.score - a.score);
}

export interface QuoteSummary {
  cotacao: Cotacao;
  total: number;
  cobertos: number;
  completo: boolean;
}

/** Totais por cotação respondida e o melhor preço de cada item. */
export function summarizeQuotes(items: OppItem[], cotacoes: Cotacao[], precos: CotacaoItem[]) {
  const respondidas = cotacoes.filter((c) => c.status === "respondida");
  const porCotacao: QuoteSummary[] = respondidas.map((c) => {
    const own = precos.filter((p) => p.cotacao_id === c.id);
    let total = Number(c.frete) || 0;
    for (const p of own) {
      const item = items.find((i) => i.id === p.opportunity_item_id);
      if (item) total += Number(p.preco_unitario) * Number(item.quantity);
    }
    return { cotacao: c, total, cobertos: own.length, completo: items.length > 0 && own.length >= items.length };
  });
  const melhorPorItem = new Map<string, { preco: number; cotacao: Cotacao }>();
  for (const p of precos) {
    const c = respondidas.find((r) => r.id === p.cotacao_id);
    if (!c) continue;
    const atual = melhorPorItem.get(p.opportunity_item_id);
    if (!atual || Number(p.preco_unitario) < atual.preco) melhorPorItem.set(p.opportunity_item_id, { preco: Number(p.preco_unitario), cotacao: c });
  }
  const completos = porCotacao.filter((q) => q.completo).sort((a, b) => a.total - b.total);
  const receita = items.reduce((sum, i) => sum + Number(i.proposed_price) * Number(i.quantity), 0);
  const melhor = completos[0] ?? null;
  const margem = melhor && receita > 0 ? ((receita - melhor.total) / receita) * 100 : null;
  return { porCotacao, melhorPorItem, melhor, receita, margem };
}

// ---------------------------------------------------------------------------
// Agente 3 · checagens
// ---------------------------------------------------------------------------

export type Nivel = "ok" | "alerta" | "erro";
export interface Checagem {
  nivel: Nivel;
  texto: string;
}

export interface DispensaStatus {
  opportunity: Opportunity;
  encontradaEm: string | null;
  termo: string | null;
  analisadaEm: string | null;
  documento: string | null;
  enviadas: number;
  respondidas: number;
  melhor: ReturnType<typeof summarizeQuotes>["melhor"];
  melhorFornecedor: string | null;
  margem: number | null;
  receita: number;
  checagens: Checagem[];
}

export function validateDispensa(args: {
  opportunity: Opportunity;
  items: OppItem[];
  cotacoes: Cotacao[];
  precos: CotacaoItem[];
  eventos: AgentEvent[];
  resultado: RadarResultado | null;
  suppliers: Supplier[];
  fornecedoresNoNicho: number;
  minMargin: number;
}): DispensaStatus {
  const { opportunity: o, items, cotacoes, precos, eventos, resultado } = args;
  const checks: Checagem[] = [];
  const triagem = eventos.find((e) => e.acao === "triagem" && e.opportunity_id === o.id);
  const documento = (triagem?.detalhes as { documento?: string | null } | null)?.documento ?? null;
  const resumo = summarizeQuotes(items, cotacoes, precos);
  const enviadas = cotacoes.filter((c) => c.status !== "rascunho").length;
  const respondidas = cotacoes.filter((c) => c.status === "respondida").length;
  const horasParaFim = o.dispute_at ? (new Date(o.dispute_at).getTime() - Date.now()) / 36e5 : null;

  // Passo do agente 1
  if (resultado) checks.push({ nivel: "ok", texto: `Encontrada no PNCP em ${dateTimeBR(resultado.created_at)} pelo termo "${resultado.termo_encontrado ?? "—"}".` });
  if (triagem) {
    checks.push(
      documento
        ? { nivel: "ok", texto: `Documento lido pela IA: ${documento}.` }
        : { nivel: "alerta", texto: "A triagem foi feita sem PDF legível (só com os dados do PNCP). Confira o edital." },
    );
  } else if (o.origem === "radar_pncp") {
    checks.push({ nivel: "erro", texto: "Não há registro da triagem desta dispensa." });
  }
  if (!items.length) checks.push({ nivel: "erro", texto: "A oportunidade não tem itens cadastrados." });
  if (horasParaFim != null && horasParaFim <= 0) checks.push({ nivel: "erro", texto: "O prazo de propostas já encerrou." });
  else if (horasParaFim != null && horasParaFim < 48) checks.push({ nivel: "alerta", texto: `Faltam ${Math.max(1, Math.round(horasParaFim))} horas para o fim das propostas.` });

  // Passo do agente 2 (só para verdes)
  if (o.triagem_ia === "verde") {
    if (args.fornecedoresNoNicho === 0) checks.push({ nivel: "erro", texto: "Nenhum fornecedor cadastrado no nicho desta dispensa." });
    if (!cotacoes.length) checks.push({ nivel: "alerta", texto: "Verde, mas nenhum fornecedor foi contatado ainda." });
    else if (!enviadas) checks.push({ nivel: "alerta", texto: `${cotacoes.length} mensagens prontas, nenhuma enviada.` });
    else checks.push({ nivel: "ok", texto: `${enviadas} fornecedores contatados, ${respondidas} responderam.` });
    const atrasadas = cotacoes.filter((c) => c.status === "enviada" && c.enviada_em && Date.now() - new Date(c.enviada_em).getTime() > 24 * 36e5);
    if (atrasadas.length) checks.push({ nivel: "alerta", texto: `${atrasadas.length} fornecedor(es) sem resposta há mais de 24 horas.` });
    if (respondidas && !resumo.melhor) checks.push({ nivel: "alerta", texto: "Nenhuma resposta cobre todos os itens ainda." });
  }
  if (resumo.melhor) {
    const aplicado = items.every((i) => Number(i.unit_cost) > 0);
    if (!aplicado) checks.push({ nivel: "alerta", texto: "Há melhor preço, mas ele ainda não foi aplicado aos itens." });
    if (resumo.margem != null) {
      checks.push(
        resumo.margem < args.minMargin
          ? { nivel: "erro", texto: `Com o melhor preço a margem fica em ${pct(resumo.margem)}, abaixo do mínimo de ${pct(args.minMargin)}.` }
          : { nivel: "ok", texto: `Melhor preço total ${brl(resumo.melhor.total)}, margem estimada de ${pct(resumo.margem)} sobre o valor de referência.` },
      );
    }
  }

  return {
    opportunity: o,
    encontradaEm: resultado?.created_at ?? null,
    termo: resultado?.termo_encontrado ?? null,
    analisadaEm: triagem?.created_at ?? null,
    documento,
    enviadas,
    respondidas,
    melhor: resumo.melhor,
    melhorFornecedor: resumo.melhor ? args.suppliers.find((s) => s.id === resumo.melhor?.cotacao.supplier_id)?.legal_name ?? null : null,
    margem: resumo.margem,
    receita: resumo.receita,
    checagens: checks,
  };
}

/** Relatório em texto do agente 3, pronto para copiar. */
export function buildReport(statuses: DispensaStatus[], buscas: RadarBusca[]) {
  const linhas: string[] = [`Relatório dos agentes · ${new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`, ""];
  linhas.push("Buscas no PNCP:");
  for (const b of buscas) linhas.push(`• ${b.nome}: última execução ${b.ultima_execucao ? dateTimeBR(b.ultima_execucao) : "nunca"}`);
  const por = (cor: string) => statuses.filter((s) => s.opportunity.triagem_ia === cor);
  linhas.push("", `Dispensas analisadas: ${statuses.length} (🟢 ${por("verde").length} · 🟡 ${por("amarelo").length} · 🔴 ${por("vermelho").length})`);
  const comPreco = statuses.filter((s) => s.melhor).sort((a, b) => (b.margem ?? -999) - (a.margem ?? -999));
  if (comPreco.length) {
    linhas.push("", "Melhores preços obtidos:");
    for (const s of comPreco) linhas.push(`• ${s.opportunity.number} · ${s.opportunity.agency ?? ""}: ${s.melhorFornecedor ?? "—"} por ${brl(s.melhor?.total)} (margem ${s.margem != null ? pct(s.margem) : "—"})`);
  }
  const pendencias = statuses.flatMap((s) => s.checagens.filter((c) => c.nivel !== "ok").map((c) => `• ${s.opportunity.number}: ${c.texto}`));
  if (pendencias.length) linhas.push("", "Pendências:", ...pendencias);
  return linhas.join("\n");
}

// ---------------------------------------------------------------------------
// Modelo oficial do WhatsApp (envio automático das verdes)
// ---------------------------------------------------------------------------

/** Texto do modelo "pedido_cotacao" que deve ser cadastrado e aprovado na Meta. */
export const TEMPLATE_COTACAO =
  "Olá, {{1}}! Aqui é da {{2}}. Estou cotando uma dispensa eletrônica com entrega em {{3}}. " +
  "Você consegue me passar preço unitário, marca/modelo, frete, prazo de entrega e se emite nota fiscal para os itens: {{4}}. " +
  "Se puder, me responda até {{5}}. Obrigado!";

// A Meta não aceita quebra de linha, tab ou mais de 4 espaços seguidos nos parâmetros.
const oneLine = (text: string, max: number) => {
  const clean = text.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean || "-";
};

/** Parâmetros {{1}}..{{5}} do modelo, montados a partir do edital. */
export function quoteTemplateParams(opts: {
  opportunity: Opportunity;
  items: OppItem[];
  supplier: Supplier;
  empresa?: string | null;
}) {
  const { opportunity: o, items, supplier: s } = opts;
  const lista: string[] = [];
  let usado = 0;
  for (const [i, item] of items.entries()) {
    const linha = `${i + 1}) ${item.description.replace(/^Item \d+ · /, "")} - ${fmtQty(Number(item.quantity))} un`;
    if (usado + linha.length > 650) {
      lista.push(`e mais ${items.length - i} itens`);
      break;
    }
    lista.push(linha);
    usado += linha.length + 2;
  }
  const prazo = o.dispute_at ? new Date(new Date(o.dispute_at).getTime() - 24 * 36e5) : null;
  return [
    oneLine(s.vendedor || s.contact_name || "tudo bem", 60),
    oneLine(opts.empresa || "nossa empresa", 60),
    oneLine(o.delivery_place || "local a confirmar", 120),
    oneLine(lista.join("; "), 700),
    oneLine(
      prazo && prazo.getTime() > Date.now()
        ? prazo.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })
        : "hoje",
      40,
    ),
  ];
}

export const renderTemplate = (params: string[]) =>
  params.reduce((text, value, i) => text.replace(`{{${i + 1}}}`, value), TEMPLATE_COTACAO);
