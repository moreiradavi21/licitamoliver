// Agente 2 · procura na internet (Google Maps/Places) fornecedores do produto pedido na dispensa,
// pega o WhatsApp de cada um (link wa.me no site ou celular do cadastro no Google) e cadastra no site.
import type { Db } from "@/lib/agentes-core.server";
import type { Database } from "@/integrations/supabase/types";

type Opportunity = Database["public"]["Tables"]["opportunities"]["Row"];
type OppItem = Database["public"]["Tables"]["opportunity_items"]["Row"];

const MAX_CONSULTAS = 3;
const MAX_NOVOS_POR_DISPENSA = 8;

interface Place {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
}

export const buscaInternetConfigurada = () => !!process.env["GOOGLE_PLACES_API_KEY"];

/** Celular brasileiro (DDD + 9 + 8 dígitos), com 55 na frente. Fixo não recebe WhatsApp na maioria dos casos. */
export function celularBR(raw: string | null | undefined) {
  let d = (raw ?? "").replace(/\D+/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  if (d.startsWith("0")) d = d.slice(1);
  return d.length === 11 && d[2] === "9" ? `55${d}` : null;
}

/** Procura links de WhatsApp (wa.me ou api.whatsapp.com) na página do fornecedor. */
export function whatsappDoHtml(html: string) {
  const m =
    html.match(/wa\.me\/\+?(\d{10,13})/i) ??
    html.match(/api\.whatsapp\.com\/send\/?\?(?:[^"'>]*&)?phone=\+?(\d{10,13})/i) ??
    html.match(/web\.whatsapp\.com\/send\/?\?(?:[^"'>]*&)?phone=\+?(\d{10,13})/i);
  if (!m?.[1]) return null;
  const d = m[1];
  return d.startsWith("55") ? d : `55${d}`;
}

async function lerSite(url: string) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; Licita360)" },
    });
    clearTimeout(timer);
    if (!response.ok) return null;
    return (await response.text()).slice(0, 600_000);
  } catch {
    return null;
  }
}

/** Termos de busca a partir dos itens (IA; se falhar, as primeiras palavras do item). */
async function montarConsultas(o: Opportunity, items: OppItem[]) {
  const descricoes = items.map((i) => i.description.replace(/^Item \d+ · /, "")).slice(0, 15);
  const fallback = [
    ...new Set(
      descricoes.map((d) => (d.split(/[,;:(]/)[0] ?? d).split(/\s+/).slice(0, 3).join(" ")),
    ),
  ]
    .slice(0, MAX_CONSULTAS)
    .map((p) => `${p} distribuidor atacado`);
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) return fallback;
  try {
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "google/gemini-3.7-flash",
        messages: [
          {
            role: "system",
            content: `Você ajuda uma revendedora a achar fornecedores no Google Maps no Brasil. A partir dos itens de uma compra pública, escreva até ${MAX_CONSULTAS} buscas curtas (3 a 6 palavras) para achar distribuidores, atacadistas ou lojas que vendem esses produtos, agrupando itens parecidos. Responda SOMENTE com JSON {"buscas":["..."]}.`,
          },
          {
            role: "user",
            content: `Objeto: ${o.notes?.slice(0, 500) ?? ""}\nItens:\n${descricoes.join("\n")}`,
          },
        ],
      }),
    });
    if (!response.ok) return fallback;
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = (payload.choices?.[0]?.message?.content ?? "").replace(/```json|```/gi, "");
    const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as {
      buscas?: string[];
    };
    const buscas = (parsed.buscas ?? [])
      .map((b) => b.trim())
      .filter((b) => b.length >= 3)
      .slice(0, MAX_CONSULTAS);
    return buscas.length ? buscas : fallback;
  } catch {
    return fallback;
  }
}

async function buscarPlaces(query: string) {
  const key = process.env["GOOGLE_PLACES_API_KEY"];
  if (!key) return [];
  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount,places.businessStatus",
    },
    body: JSON.stringify({
      textQuery: query,
      languageCode: "pt-BR",
      regionCode: "BR",
      pageSize: 20,
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Google Places ${response.status}: ${body.slice(0, 200)}`);
  }
  const json = (await response.json()) as { places?: Place[] };
  return json.places ?? [];
}

const ufDoEndereco = (endereco: string | undefined) =>
  endereco?.match(/\b([A-Z]{2}),\s*\d{5}-?\d{3}/)?.[1] ?? null;
const cidadeDoEndereco = (endereco: string | undefined) =>
  endereco?.match(/,\s*([^,\d]+?)\s*-\s*[A-Z]{2},/)?.[1]?.trim() ?? null;

export interface ResultadoBuscaInternet {
  consultas: string[];
  encontrados: number;
  cadastrados: string[];
  falhas: string[];
}

/**
 * Busca fornecedores do produto da dispensa no Google, fica só com quem tem WhatsApp
 * e cadastra no site (origem "internet", confiança "cautela"). Vira fornecedor do nicho quando responder com orçamento.
 */
export async function buscarFornecedoresNaInternet(
  supabase: Db,
  userId: string,
  o: Opportunity,
  items: OppItem[],
): Promise<ResultadoBuscaInternet> {
  const out: ResultadoBuscaInternet = {
    consultas: [],
    encontrados: 0,
    cadastrados: [],
    falhas: [],
  };
  if (!buscaInternetConfigurada() || !items.length) return out;
  out.consultas = await montarConsultas(o, items);

  const vistos = new Map<string, Place>();
  for (const q of out.consultas) {
    try {
      for (const p of await buscarPlaces(q))
        if (p.businessStatus !== "CLOSED_PERMANENTLY" && !vistos.has(p.id)) vistos.set(p.id, p);
    } catch (e) {
      out.falhas.push((e as Error).message);
    }
  }
  out.encontrados = vistos.size;

  const { data: existentes } = await supabase
    .from("suppliers")
    .select("id, google_place_id, whatsapp, telefone")
    .eq("user_id", userId);
  const jaTem = new Set(
    (existentes ?? []).flatMap((s) => (s.google_place_id ? [s.google_place_id] : [])),
  );
  const fones = new Set(
    (existentes ?? []).flatMap((s) =>
      [s.whatsapp, s.telefone].map((x) => (x ?? "").replace(/\D+/g, "")).filter(Boolean),
    ),
  );

  // Melhor avaliados primeiro.
  const candidatos = [...vistos.values()]
    .filter((p) => !jaTem.has(p.id))
    .sort(
      (a, b) =>
        (b.rating ?? 0) * Math.log10((b.userRatingCount ?? 0) + 10) -
        (a.rating ?? 0) * Math.log10((a.userRatingCount ?? 0) + 10),
    );

  const termo = out.consultas[0] ?? "";
  for (const p of candidatos) {
    if (out.cadastrados.length >= MAX_NOVOS_POR_DISPENSA) break;
    let whatsapp = celularBR(p.internationalPhoneNumber ?? p.nationalPhoneNumber);
    if (!whatsapp && p.websiteUri) {
      const html = await lerSite(p.websiteUri);
      if (html) whatsapp = whatsappDoHtml(html);
    }
    if (!whatsapp || fones.has(whatsapp) || fones.has(whatsapp.slice(2))) continue;
    const nome = p.displayName?.text ?? "Fornecedor";
    const { data: novo, error } = await supabase
      .from("suppliers")
      .insert({
        user_id: userId,
        legal_name: nome,
        whatsapp,
        telefone: p.nationalPhoneNumber ?? null,
        website: p.websiteUri ?? null,
        uf: ufDoEndereco(p.formattedAddress),
        cidade: cidadeDoEndereco(p.formattedAddress),
        categories: out.consultas,
        trust_level: "cautela",
        origem: "internet",
        google_place_id: p.id,
        notes: `Encontrado na internet (Google) pelo agente 2 buscando "${termo}" para a dispensa ${o.number}. Endereço: ${p.formattedAddress ?? "—"}. Nota no Google: ${p.rating ?? "—"} (${p.userRatingCount ?? 0} avaliações).`,
      })
      .select("id")
      .single();
    if (error || !novo) {
      out.falhas.push(`${nome}: ${error?.message ?? "erro ao cadastrar"}`);
      continue;
    }
    fones.add(whatsapp);
    // O nicho só é ligado quando o fornecedor mandar orçamento (ver whatsapp-respostas.server.ts).
    out.cadastrados.push(novo.id);
  }

  await supabase.from("agente_eventos").insert({
    user_id: userId,
    agente: "fornecedores",
    acao: "busca_internet",
    descricao: `Buscou na internet ${out.consultas.map((q) => `"${q}"`).join(", ")} para a dispensa ${o.number}: ${out.encontrados} empresas, ${out.cadastrados.length} novas com WhatsApp cadastradas.`,
    opportunity_id: o.id,
    detalhes: { ...out },
  });
  return out;
}
