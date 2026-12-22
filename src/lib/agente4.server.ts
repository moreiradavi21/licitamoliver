// Agente 5 · Resgate de buscas.
// Quando o PNCP falha num termo (ex.: erro 520), repete o termo depois de uma pausa e,
// se ainda falhar, pesquisa com sinônimos. O que achar entra no radar como uma busca normal
// (mesma análise, mesmo farol, mesmo agente 3), sem duplicar contratações.
import type { Json } from "@/integrations/supabase/types";
import {
  pesquisarTermo,
  rotuloFalho,
  type Achado,
  type Db,
  type Falho,
} from "@/lib/agentes-core.server";

const PAUSA_MS = 4000;
const MAX_SINONIMOS = 4;

const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface ResultadoResgate {
  /** Termos que voltaram a funcionar na segunda tentativa. */
  repetidos: string[];
  /** Termo original → sinônimos que funcionaram. */
  porSinonimo: Record<string, string[]>;
  /** Termos que nem a repetição nem os sinônimos conseguiram pesquisar. */
  semSucesso: string[];
  /** Contratações que o resgate acrescentou à busca. */
  achadas: number;
}

export async function resgatarTermos(
  supabase: Db,
  userId: string,
  falhos: Falho[],
  found: Map<string, Achado>,
  /** Hora limite (ms): o que não couber fica como "sem sucesso" até a próxima busca. */
  prazo: number,
): Promise<ResultadoResgate> {
  const out: ResultadoResgate = { repetidos: [], porSinonimo: {}, semSucesso: [], achadas: 0 };
  const antes = found.size;

  const termos = falhos.map(rotuloFalho);
  for (const falho of falhos) {
    const { termo, modalidade } = falho;
    const rotulo = rotuloFalho(falho);
    if (Date.now() + PAUSA_MS > prazo) {
      out.semSucesso.push(rotulo);
      continue;
    }
    // 1) Repete o termo original depois de uma pausa (o 520 costuma ser passageiro).
    await esperar(PAUSA_MS);
    try {
      await pesquisarTermo(termo, modalidade, found);
      out.repetidos.push(rotulo);
      continue;
    } catch {
      // segue para os sinônimos
    }

    // 2) Pesquisa com sinônimos.
    const sinonimos = Date.now() < prazo ? await gerarSinonimos(termo) : [];
    const ok: string[] = [];
    for (const s of sinonimos) {
      if (Date.now() > prazo) break;
      await esperar(1000);
      try {
        await pesquisarTermo(s, modalidade, found, `${s} (no lugar de ${termo})`);
        ok.push(s);
      } catch {
        // tenta o próximo
      }
    }
    if (ok.length) out.porSinonimo[rotulo] = ok;
    else out.semSucesso.push(rotulo);
  }
  out.achadas = found.size - antes;

  const partes = [
    out.repetidos.length && `repetiu com sucesso: ${out.repetidos.join(", ")}`,
    ...Object.entries(out.porSinonimo).map(([t, s]) => `"${t}" pesquisado como ${s.join(", ")}`),
    out.semSucesso.length && `sem sucesso: ${out.semSucesso.join(", ")}`,
  ].filter(Boolean);
  await supabase.from("agente_eventos").insert({
    user_id: userId,
    agente: "resgate",
    acao: "resgate_busca",
    descricao: `O PNCP falhou em ${termos.join(", ")}. ${partes.join("; ")}. ${out.achadas} contratações a mais na busca.`,
    detalhes: { termos, ...out } as unknown as NonNullable<Json>,
  });
  return out;
}

/** Sinônimos e variações do termo para pesquisar no PNCP (IA; se falhar, variações simples). */
export async function gerarSinonimos(termo: string): Promise<string[]> {
  const t = termo.trim().toLowerCase();
  const simples = [
    t.endsWith("s") ? t.slice(0, -1) : `${t}s`,
    t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
  ].filter((v) => v && v !== t);
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) return [...new Set(simples)].slice(0, MAX_SINONIMOS);
  try {
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "google/gemini-3.7-flash",
        messages: [
          {
            role: "system",
            content: `Você ajuda a pesquisar compras públicas no PNCP (Brasil). Para o termo dado, liste até ${MAX_SINONIMOS} sinônimos, variações ou nomes que órgãos públicos costumam usar nos editais para o mesmo produto (1 a 3 palavras cada, em português, sem repetir o termo). Responda SOMENTE com JSON {"sinonimos":["..."]}.`,
          },
          { role: "user", content: termo },
        ],
      }),
    });
    if (!response.ok) throw new Error(String(response.status));
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = (payload.choices?.[0]?.message?.content ?? "").replace(/```json|```/gi, "");
    const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as {
      sinonimos?: string[];
    };
    const lista = (parsed.sinonimos ?? [])
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length >= 3 && s !== t);
    return [...new Set(lista.length ? lista : simples)].slice(0, MAX_SINONIMOS);
  } catch {
    return [...new Set(simples)].slice(0, MAX_SINONIMOS);
  }
}
