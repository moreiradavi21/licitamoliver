// Descobre o nicho de uma oportunidade a partir do texto (objeto + itens). Roda em qualquer lugar.

export const normalizar = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const palavras = (nome: string) =>
  normalizar(nome)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4)
    .map((w) => (w.length > 6 ? w.slice(0, 6) : w.replace(/s$/, "")));

interface Catalogo {
  niches: Array<{ id: string; nome: string }>;
  subniches: Array<{ id: string; nicho_id: string; nome: string }>;
  micros?: Array<{ id: string; subnicho_id: string; nome: string }>;
}

/** Escolhe o nicho/subnicho cujo nome mais aparece no texto. Devolve null se nada bater. */
export function inferirNichoPorTexto(texto: string, cat: Catalogo) {
  const t = normalizar(texto);
  const hits = (nome: string) => palavras(nome).filter((w) => t.includes(w)).length;
  let best: { nicho_id: string; subnicho_id: string | null; score: number } | null = null;
  for (const n of cat.niches) {
    const base = hits(n.nome);
    if (base && (!best || base > best.score))
      best = { nicho_id: n.id, subnicho_id: null, score: base };
    for (const s of cat.subniches.filter((x) => x.nicho_id === n.id)) {
      const micros = (cat.micros ?? [])
        .filter((m) => m.subnicho_id === s.id)
        .reduce((acc, m) => acc + hits(m.nome), 0);
      const score = base + hits(s.nome) * 2 + micros;
      if (score > (best?.score ?? 0) && hits(s.nome) + micros > 0)
        best = { nicho_id: n.id, subnicho_id: s.id, score };
    }
  }
  return best;
}
