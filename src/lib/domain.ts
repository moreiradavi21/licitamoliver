export type StatusKey =
  | "nova"
  | "analise"
  | "cotando"
  | "aprovada"
  | "nao_participar"
  | "disputa"
  | "ganha"
  | "perdida"
  | "execucao"
  | "recebida";

export const STATUS: Record<StatusKey, { label: string; dot: string; emoji: string }> = {
  nova: { label: "Nova oportunidade", dot: "bg-warning", emoji: "🟡" },
  analise: { label: "Em análise", dot: "bg-info", emoji: "🔵" },
  cotando: { label: "Cotando fornecedores", dot: "bg-warning", emoji: "🟠" },
  aprovada: { label: "Aprovada para disputar", dot: "bg-chart-5", emoji: "🟣" },
  nao_participar: { label: "Não participar", dot: "bg-destructive", emoji: "🔴" },
  disputa: { label: "Em disputa", dot: "bg-info", emoji: "⚔️" },
  ganha: { label: "Ganha", dot: "bg-success", emoji: "🟢" },
  perdida: { label: "Perdida", dot: "bg-muted-foreground", emoji: "⚫" },
  execucao: { label: "Em execução", dot: "bg-chart-2", emoji: "📦" },
  recebida: { label: "Recebida/paga", dot: "bg-success", emoji: "💰" },
};

export const STATUS_ORDER = Object.keys(STATUS) as StatusKey[];

export const CLASSIFICATIONS = [
  { value: "informatica", label: "Informática" },
  { value: "eletronicos", label: "Eletrônicos" },
  { value: "expediente", label: "Expediente" },
  { value: "outros", label: "Outros" },
] as const;

export const TRUST_LEVELS = [
  { value: "confiavel", label: "🟢 Confiável" },
  { value: "cautela", label: "🟡 Testar com cautela" },
  { value: "evitar", label: "🔴 Evitar" },
] as const;

export const SUPPLIER_ROLES = [
  { value: "principal", label: "Principal" },
  { value: "alternativo", label: "Alternativa" },
  { value: "emergencia", label: "Emergência" },
] as const;

export const TRAFFIC = {
  verde: { label: "Oportunidade boa", className: "text-success", emoji: "🟢" },
  amarelo: { label: "Atenção", className: "text-warning", emoji: "🟡" },
  vermelho: { label: "Não participar", className: "text-destructive", emoji: "🔴" },
} as const;

export type TrafficKey = keyof typeof TRAFFIC;

export const brl = (value: number | null | undefined) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number.isFinite(Number(value)) ? Number(value) : 0,
  );

export const pct = (value: number | null | undefined) =>
  `${(Number(value) || 0).toFixed(1).replace(".", ",")}%`;

export const dateTimeBR = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

export const dateBR = (value: string | null | undefined) =>
  value ? new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR") : "—";

export interface CostInput {
  unitCost: number;
  quantity: number;
  freight: number;
  taxes: number;
  otherCosts: number;
  riskReserve: number;
  price: number;
}

export interface CostResult {
  realUnitCost: number;
  totalCost: number;
  revenue: number;
  grossProfit: number;
  netProfit: number;
  margin: number;
  roi: number;
  minPrice: number;
  recommendedPrice: number;
}

export function computeCost(input: CostInput, minMargin = 8, goodMargin = 15): CostResult {
  const qty = Math.max(input.quantity || 0, 0);
  const base = (input.unitCost || 0) * qty;
  const totalCost =
    base + (input.freight || 0) + (input.taxes || 0) + (input.otherCosts || 0) + (input.riskReserve || 0);
  const realUnitCost = qty > 0 ? totalCost / qty : 0;
  const revenue = (input.price || 0) * qty;
  const grossProfit = revenue - base;
  const netProfit = revenue - totalCost;
  const margin = revenue > 0 ? (netProfit / revenue) * 100 : 0;
  const roi = totalCost > 0 ? (netProfit / totalCost) * 100 : 0;
  const minPrice = realUnitCost / (1 - minMargin / 100 || 1);
  const recommendedPrice = realUnitCost / (1 - goodMargin / 100 || 1);
  return { realUnitCost, totalCost, revenue, grossProfit, netProfit, margin, roi, minPrice, recommendedPrice };
}

export function marginVerdict(margin: number, minMargin = 8, goodMargin = 15) {
  if (margin < minMargin)
    return {
      key: "vermelho" as TrafficKey,
      label: `NÃO RECOMENDADO — margem abaixo de ${minMargin}%`,
    };
  if (margin < goodMargin)
    return {
      key: "amarelo" as TrafficKey,
      label: `ATENÇÃO — margem entre ${minMargin}% e ${goodMargin}%`,
    };
  return { key: "verde" as TrafficKey, label: `BOM — margem acima de ${goodMargin}%` };
}

/** Prazo de entrega (em dias) a partir do qual a oportunidade é considerada de entrega curta. */
export const SHORT_DELIVERY_DAYS = 10;

/** Status em que ainda faz sentido acompanhar o semáforo e os alertas. */
export const ACTIVE_STATUSES: StatusKey[] = ["nova", "analise", "cotando", "aprovada", "disputa", "ganha", "execucao"];

/** Status em que a confirmação de estoque pelo fornecedor ainda é necessária. */
export const SUPPLIER_CHECK_STATUSES: StatusKey[] = ["cotando", "aprovada", "disputa", "ganha", "execucao"];

/** Status em que o prazo de entrega ainda é um risco (antes de entregar). */
export const DELIVERY_RISK_STATUSES: StatusKey[] = ["nova", "analise", "cotando", "aprovada", "disputa", "ganha"];

export interface PricedItem {
  unit_cost: number | string | null;
  quantity: number | string | null;
  freight: number | string | null;
  taxes: number | string | null;
  other_costs: number | string | null;
  risk_reserve: number | string | null;
  proposed_price: number | string | null;
  stock_confirmed: boolean | null;
}

export interface OpportunityTotals {
  cost: number;
  revenue: number;
  profit: number;
  margin: number;
  priced: boolean;
  allStock: boolean;
}

export function opportunityTotals(items: PricedItem[], minMargin = 8, goodMargin = 15): OpportunityTotals {
  const totals = items.reduce(
    (acc, it) => {
      const r = computeCost(
        {
          unitCost: Number(it.unit_cost),
          quantity: Number(it.quantity),
          freight: Number(it.freight),
          taxes: Number(it.taxes),
          otherCosts: Number(it.other_costs),
          riskReserve: Number(it.risk_reserve),
          price: Number(it.proposed_price),
        },
        minMargin,
        goodMargin,
      );
      acc.cost += r.totalCost;
      acc.revenue += r.revenue;
      acc.profit += r.netProfit;
      return acc;
    },
    { cost: 0, revenue: 0, profit: 0 },
  );
  const margin = totals.revenue > 0 ? (totals.profit / totals.revenue) * 100 : 0;
  return {
    ...totals,
    margin,
    priced: totals.revenue > 0,
    allStock: items.length > 0 && items.every((i) => i.stock_confirmed),
  };
}

export interface SignalsOpportunity {
  status: string;
  archived_at?: string | null;
  supplier_confirmed: boolean;
  documents_pending: boolean;
  delivery_days: number | null;
  estimated_value?: number | string | null;
  estimated_profit?: number | string | null;
}

export interface TrafficReason {
  ok: boolean;
  text: string;
}

export interface OpportunitySignals {
  traffic: TrafficKey;
  reasons: TrafficReason[];
  margin: number | null;
  supplierConfirmed: boolean;
  shortDelivery: boolean;
  totals: OpportunityTotals;
}

/**
 * Calcula o semáforo a partir de margem, confirmação do fornecedor e prazo de entrega.
 * - 🔴 margem abaixo da mínima (Configurações).
 * - 🟡 margem entre a mínima e a boa, sem itens precificados, fornecedor sem confirmar estoque
 *   ou prazo de entrega curto.
 * - 🟢 margem boa, fornecedor confirmado e prazo viável.
 */
export function opportunitySignals(
  opp: SignalsOpportunity,
  items: PricedItem[],
  minMargin = 8,
  goodMargin = 15,
): OpportunitySignals {
  const totals = opportunityTotals(items, minMargin, goodMargin);
  const estValue = Number(opp.estimated_value ?? 0);
  const estProfit = opp.estimated_profit == null ? null : Number(opp.estimated_profit);
  const margin = totals.priced
    ? totals.margin
    : estValue > 0 && estProfit != null
      ? (estProfit / estValue) * 100
      : null;

  const supplierConfirmed = opp.supplier_confirmed || totals.allStock;
  const shortDelivery = opp.delivery_days != null && opp.delivery_days <= SHORT_DELIVERY_DAYS;

  const reasons: TrafficReason[] = [];
  let traffic: TrafficKey = "verde";
  const worsen = (to: TrafficKey) => {
    if (to === "vermelho" || (to === "amarelo" && traffic === "verde")) traffic = to;
  };

  if (margin == null) {
    worsen("amarelo");
    reasons.push({ ok: false, text: "Sem itens precificados para calcular a margem" });
  } else {
    const verdict = marginVerdict(margin, minMargin, goodMargin);
    worsen(verdict.key);
    reasons.push({ ok: verdict.key === "verde", text: `Margem ${pct(margin)} — ${verdict.label}` });
  }

  if (supplierConfirmed) {
    reasons.push({ ok: true, text: "Fornecedor confirmou estoque" });
  } else {
    worsen("amarelo");
    reasons.push({ ok: false, text: "Fornecedor ainda não confirmou estoque" });
  }

  if (opp.delivery_days == null) {
    reasons.push({ ok: true, text: "Prazo de entrega não informado" });
  } else if (shortDelivery) {
    worsen("amarelo");
    reasons.push({ ok: false, text: `Prazo de entrega curto (${opp.delivery_days} dias)` });
  } else {
    reasons.push({ ok: true, text: `Prazo de entrega viável (${opp.delivery_days} dias)` });
  }

  return { traffic, reasons, margin, supplierConfirmed, shortDelivery, totals };
}

export const isActiveOpportunity = (opp: { status: string; archived_at?: string | null }) =>
  !opp.archived_at && ACTIVE_STATUSES.includes(opp.status as StatusKey);
