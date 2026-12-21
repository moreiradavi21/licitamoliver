import { supabase } from "@/integrations/supabase/client";
import type { TablesInsert } from "@/integrations/supabase/types";

/** Converte os dados extraídos pela IA (document_analyses.extracted) em registros do sistema. */

export const textValue = (value: unknown) => String(value ?? "").trim();

/** "R$ 1.234,56" → "1234.56"; "30 dias" → "30". Retorna "" quando não há número. */
export function numberValue(value: unknown) {
  const raw = textValue(value)
    .replace(/R\$\s?/gi, "")
    .replace(/\s/g, "");
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const match = normalized.match(/-?\d+(?:\.\d+)?/);
  return match ? match[0] : "";
}

/** "25/12/2026 14:00" ou ISO → "2026-12-25" (ou "2026-12-25T14:00" com withTime). */
export function dateValue(value: unknown, withTime = false) {
  const raw = textValue(value);
  if (!raw) return "";
  const br = raw.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (br) {
    const date = `${br[3]}-${br[2]}-${br[1]}`;
    return withTime ? `${date}T${br[4] ?? "00"}:${br[5] ?? "00"}` : date;
  }
  const iso = raw.match(/\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2})?/);
  if (!iso) return "";
  return withTime ? iso[0].replace(" ", "T").slice(0, 16) : iso[0].slice(0, 10);
}

export const extractedOf = (extracted: unknown) => (extracted ?? {}) as Record<string, unknown>;

export function extractedItems(extracted: unknown) {
  const data = extractedOf(extracted);
  return Array.isArray(data["itens"]) ? (data["itens"] as Record<string, unknown>[]) : [];
}

/** Itens do edital prontos para inserir em opportunity_items. */
export function analysisItemRows(
  extracted: unknown,
  userId: string,
  opportunityId: string,
): TablesInsert<"opportunity_items">[] {
  return extractedItems(extracted).map((item) => ({
    user_id: userId,
    opportunity_id: opportunityId,
    description: textValue(item["descricao"]) || "Item do edital",
    quantity: Number(numberValue(item["quantidade"]) || 1),
    unit_cost: 0,
    proposed_price: Number(numberValue(item["valor_unitario_estimado"]) || 0),
  }));
}

type AnalysisSource = {
  id: string;
  file_name: string;
  summary: string | null;
  extracted: unknown;
};

/**
 * Cria a oportunidade com os dados extraídos da análise, insere os itens e vincula
 * a análise à nova oportunidade. Retorna o id da oportunidade criada.
 */
export async function createOpportunityFromAnalysis(analysis: AnalysisSource, userId: string) {
  const data = extractedOf(analysis.extracted);
  const num = (key: string) => {
    const n = Number(numberValue(data[key]));
    return numberValue(data[key]) && Number.isFinite(n) ? n : null;
  };
  const dispute = dateValue(data["data_disputa"], true);
  const number =
    textValue(data["numero_dispensa"]) ||
    `A definir (${analysis.file_name.replace(/\.[^.]+$/, "")})`.slice(0, 200);

  const { data: opportunity, error } = await supabase
    .from("opportunities")
    .insert({
      user_id: userId,
      number,
      agency: textValue(data["orgao"]) || null,
      uasg: textValue(data["uasg"]) || null,
      platform: textValue(data["plataforma"]) || null,
      process_url: textValue(data["link_processo"]) || null,
      published_at: dateValue(data["data_publicacao"]) || null,
      dispute_at: dispute ? new Date(dispute).toISOString() : null,
      delivery_place: textValue(data["local_entrega"]) || null,
      delivery_days: num("prazo_entrega") === null ? null : Math.round(num("prazo_entrega")!),
      payment_days: num("prazo_pagamento") === null ? null : Math.round(num("prazo_pagamento")!),
      estimated_value: num("valor_estimado"),
      classification: "outros",
      status: "analise",
      notes: analysis.summary ? `Resumo da análise do edital: ${analysis.summary}` : null,
    })
    .select("id")
    .single();
  if (error) throw error;
  if (!opportunity) throw new Error("Não foi possível criar a oportunidade");

  const rows = analysisItemRows(analysis.extracted, userId, opportunity.id);
  if (rows.length > 0) {
    const { error: itemsError } = await supabase.from("opportunity_items").insert(rows);
    if (itemsError) {
      // Evita deixar uma oportunidade pela metade se os itens falharem.
      await supabase.from("opportunities").delete().eq("id", opportunity.id);
      throw itemsError;
    }
  }

  const { error: linkError } = await supabase
    .from("document_analyses")
    .update({ opportunity_id: opportunity.id })
    .eq("id", analysis.id);
  if (linkError) throw linkError;

  return { id: opportunity.id, itemCount: rows.length };
}
