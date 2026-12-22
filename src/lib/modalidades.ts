// Modalidades de contratação do PNCP que o radar pesquisa. Roda em qualquer lugar.

export const DISPENSA = "8";
export const PREGAO = "6";
export const CONCORRENCIA = "4";

export const MODALIDADES = [
  { id: DISPENSA, nome: "Dispensa eletrônica", curto: "Dispensa", minusculo: "dispensa" },
  { id: PREGAO, nome: "Pregão eletrônico", curto: "Pregão", minusculo: "pregão" },
  {
    id: CONCORRENCIA,
    nome: "Concorrência eletrônica",
    curto: "Concorrência",
    minusculo: "concorrência",
  },
] as const;

export const MODALIDADE_IDS: string[] = MODALIDADES.map((m) => m.id);

/** Oportunidades antigas ou manuais não têm modalidade gravada: contam como dispensa. */
export const modalidadeDe = (id: string | null | undefined) =>
  MODALIDADES.find((m) => m.id === id) ?? MODALIDADES[0];

export const ehDispensa = (id: string | null | undefined) => !id || id === DISPENSA;
