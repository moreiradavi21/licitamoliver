// Cliente da API pública do PNCP (Portal Nacional de Contratações Públicas).
// Usado só no servidor: nada é baixado no computador do usuário.

const PNCP = "https://pncp.gov.br";

export interface PncpSearchHit {
  numero_controle_pncp: string;
  orgao_cnpj: string;
  ano: string;
  numero_sequencial: string;
  title: string;
  description: string;
  orgao_nome: string;
  unidade_nome: string;
  uf: string;
  municipio_nome: string;
  valor_total_estimado: number | null;
  data_publicacao_pncp: string | null;
  data_fim_vigencia: string | null;
  link_sistema_origem: string | null;
  modalidade_licitacao_id: string;
  situacao_nome: string | null;
  cancelado: boolean;
}

export interface PncpCompra {
  numeroControlePNCP: string;
  objetoCompra: string;
  informacaoComplementar: string | null;
  valorTotalEstimado: number | null;
  dataPublicacaoPncp: string | null;
  dataAberturaProposta: string | null;
  dataEncerramentoProposta: string | null;
  linkSistemaOrigem: string | null;
  numeroCompra: string;
  anoCompra: number;
  processo: string | null;
  modalidadeNome: string;
  modoDisputaNome: string | null;
  situacaoCompraNome: string;
  orgaoEntidade: { cnpj: string; razaoSocial: string };
  unidadeOrgao: { codigoUnidade: string; nomeUnidade: string; municipioNome: string; ufSigla: string };
}

export interface PncpItem {
  numeroItem: number;
  descricao: string;
  quantidade: number;
  unidadeMedida: string;
  valorUnitarioEstimado: number | null;
  valorTotal: number | null;
  materialOuServico: string;
  tipoBeneficioNome: string | null;
  informacaoComplementar: string | null;
}

export interface PncpArquivo {
  url: string;
  titulo: string;
  tipoDocumentoId: number;
  tipoDocumentoNome: string;
  statusAtivo: boolean;
}

async function getJson<T>(url: string, limiteMs = 20_000): Promise<T> {
  // Sem resposta no limite, desiste: uma chamada presa não pode travar a rodada inteira.
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(limiteMs),
  });
  if (response.status === 204) return [] as unknown as T;
  if (!response.ok) throw new Error(`PNCP respondeu ${response.status} em ${new URL(url).pathname}`);
  return (await response.json()) as T;
}

const TENTATIVAS = 5;
/** Tempo total de uma consulta, somando as tentativas. */
const TEMPO_MAXIMO_MS = 10_000;

/** A busca por palavra do PNCP cai com frequência, em menos de 1 s: repete com pausas curtas. */
async function getJsonInsistente<T>(url: string): Promise<T> {
  const fim = Date.now() + TEMPO_MAXIMO_MS;
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await getJson<T>(url, Math.max(1000, fim - Date.now()));
    } catch (error) {
      if (tentativa >= TENTATIVAS || Date.now() + tentativa * 700 >= fim) throw error;
      await new Promise((resolve) => setTimeout(resolve, tentativa * 700));
    }
  }
}

/** Busca contratações de uma modalidade, com propostas abertas, que mencionem o termo. */
export async function searchContratacoes(
  termo: string,
  modalidade: string,
  pagina = 1,
  tamanho = 50,
) {
  const params = new URLSearchParams({
    q: termo,
    tipos_documento: "edital",
    ordenacao: "-data",
    pagina: String(pagina),
    tam_pagina: String(tamanho),
    status: "recebendo_proposta",
    modalidades: modalidade,
  });
  const data = await getJsonInsistente<{ items?: PncpSearchHit[]; total?: number }>(
    `${PNCP}/api/search/?${params}`,
  );
  return { items: data.items ?? [], total: data.total ?? 0 };
}

export const compraPath = (cnpj: string, ano: number | string, seq: number | string) =>
  `orgaos/${cnpj}/compras/${ano}/${seq}`;

export const linkPncp = (cnpj: string, ano: number | string, seq: number | string) =>
  `${PNCP}/app/editais/${cnpj}/${ano}/${seq}`;

export function getCompra(cnpj: string, ano: number, seq: number) {
  return getJson<PncpCompra>(`${PNCP}/api/consulta/v1/${compraPath(cnpj, ano, seq)}`);
}

export async function getItens(cnpj: string, ano: number, seq: number) {
  const all: PncpItem[] = [];
  for (let pagina = 1; pagina <= 10; pagina++) {
    const page = await getJson<PncpItem[]>(
      `${PNCP}/api/pncp/v1/${compraPath(cnpj, ano, seq)}/itens?pagina=${pagina}&tamanhoPagina=100`,
    );
    all.push(...page);
    if (page.length < 100) break;
  }
  return all;
}

export function getArquivos(cnpj: string, ano: number, seq: number) {
  return getJson<PncpArquivo[]>(`${PNCP}/api/pncp/v1/${compraPath(cnpj, ano, seq)}/arquivos`);
}

// Ordem de preferência para a leitura da IA: TR, aviso de contratação direta, edital, demais.
const DOC_PRIORITY: Record<number, number> = { 4: 0, 1: 1, 2: 2 };

export function rankArquivos(arquivos: PncpArquivo[]) {
  return arquivos
    .filter((a) => a.statusAtivo !== false)
    .sort((a, b) => (DOC_PRIORITY[a.tipoDocumentoId] ?? 9) - (DOC_PRIORITY[b.tipoDocumentoId] ?? 9));
}

const MAX_PDF_BYTES = 15 * 1024 * 1024;

/** Lê o PDF direto do PNCP para a memória do servidor e devolve em base64 (ou null se não for PDF). */
export async function fetchPdfBase64(url: string): Promise<string | null> {
  const response = await fetch(url, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) return null;
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_PDF_BYTES) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_PDF_BYTES) return null;
  // Só PDFs: arquivos .zip ou planilhas ficam de fora da leitura da IA.
  if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) return null;
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
