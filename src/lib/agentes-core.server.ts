// Lógica dos agentes que roda no servidor. Usada pelos botões da página e pela rotina diária.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnalisarInput, BuscarInput } from "@/lib/agentes-schemas";
import type { Database, Json } from "@/integrations/supabase/types";
import { contemPalavra, pareceServico } from "@/lib/categorias";
import { modalidadeDe } from "@/lib/modalidades";
import {
  fetchPdfBase64,
  getArquivos,
  getCompra,
  getItens,
  linkPncp,
  rankArquivos,
  searchContratacoes,
  type PncpSearchHit,
} from "@/lib/pncp";

export type Db = SupabaseClient<Database>;

export type Achado = { hit: PncpSearchHit; termo: string };

export type Falho = { termo: string; modalidade: string; erro: string };
export const rotuloFalho = (f: Falho) => `${f.termo} (${modalidadeDe(f.modalidade).minusculo})`;

/** Pesquisa um termo numa modalidade (até 2 páginas) e junta as contratações encontradas. */
export async function pesquisarTermo(
  termo: string,
  modalidade: string,
  found: Map<string, Achado>,
  rotulo = termo,
) {
  for (let pagina = 1; pagina <= 2; pagina++) {
    const { items, total } = await searchContratacoes(termo, modalidade, pagina, 50);
    for (const hit of items) {
      if (hit.cancelado || hit.modalidade_licitacao_id !== modalidade) continue;
      // Suspensa, anulada ou revogada: se voltar a "divulgada", entra na próxima busca.
      if (hit.situacao_nome && !/^divulgada/i.test(hit.situacao_nome)) continue;
      if (!found.has(hit.numero_controle_pncp))
        found.set(hit.numero_controle_pncp, { hit, termo: rotulo });
    }
    if (pagina * 50 >= total) break;
  }
}

/** Aplica os filtros da busca (UF, valor, prazo, palavras excluídas, obras e serviços) e monta as linhas de radar_resultados. */
export function linhasResultado(userId: string, data: BuscarInput, found: Map<string, Achado>) {
  const now = Date.now();
  return [...found.values()]
    .filter(({ hit }) => {
      if (data.ufs.length && !data.ufs.includes(hit.uf)) return false;
      // O PNCP às vezes manda 0 quando o valor não foi informado.
      const valor = hit.valor_total_estimado || null;
      if (data.excluir.length && contemPalavra(hit.description ?? "", data.excluir)) return false;
      if (data.soMateriais && pareceServico(hit.description ?? "")) return false;
      if (data.valorMinimo != null && valor != null && valor < data.valorMinimo) return false;
      if (data.valorMaximo != null && valor != null && valor > data.valorMaximo) return false;
      if (hit.data_fim_vigencia && new Date(hit.data_fim_vigencia).getTime() < now) return false;
      return true;
    })
    .map(({ hit, termo }) => ({
      user_id: userId,
      busca_id: data.buscaId ?? null,
      numero_controle_pncp: hit.numero_controle_pncp,
      orgao_cnpj: hit.orgao_cnpj,
      ano: Number(hit.ano),
      sequencial: Number(hit.numero_sequencial),
      titulo: hit.title,
      objeto: hit.description,
      orgao_nome: hit.orgao_nome,
      unidade_nome: hit.unidade_nome,
      uf: hit.uf,
      municipio: hit.municipio_nome,
      valor_estimado: hit.valor_total_estimado || null,
      modalidade_id: hit.modalidade_licitacao_id,
      analise_automatica: data.analiseAutomatica,
      data_publicacao: hit.data_publicacao_pncp,
      data_fim_propostas: hit.data_fim_vigencia,
      link_sistema: hit.link_sistema_origem,
      termo_encontrado: termo,
    }));
}

/** Grava as contratações achadas e devolve quantas são novas. */
async function salvarResultados(
  supabase: Db,
  userId: string,
  data: BuscarInput,
  rows: ReturnType<typeof linhasResultado>,
) {
  if (!rows.length) return 0;
  // Não sobrescreve resultados já importados ou descartados.
  const { data: inserted, error } = await supabase
    .from("radar_resultados")
    .upsert(rows, { onConflict: "user_id,numero_controle_pncp", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(error.message);
  // Já estava na lista por uma busca sem análise automática: passa para a fila do agente 2.
  if (data.analiseAutomatica) {
    const ids = rows.map((r) => r.numero_controle_pncp);
    for (let de = 0; de < ids.length; de += 100)
      await supabase
        .from("radar_resultados")
        .update({ analise_automatica: true })
        .eq("user_id", userId)
        .eq("status", "novo")
        .eq("analise_automatica", false)
        .in("numero_controle_pncp", ids.slice(de, de + 100));
  }
  return inserted?.length ?? 0;
}

/** Tempo para começar pesquisas novas; o que faltar fica para a próxima rodada. */
const LIMITE_BUSCA_MS = 15_000;
/** Folga para o agente 5 refazer o que falhou. */
const FOLGA_RESGATE_MS = 5_000;

/**
 * Roda a busca a partir de `inicio`, um passo por modalidade × termo, até acabar ou até o limite
 * de tempo. `proximo` diz onde continuar (0 quando a busca terminou).
 */
export async function buscarCore(
  supabase: Db,
  userId: string,
  data: BuscarInput,
  limiteMs = LIMITE_BUSCA_MS,
) {
  const comeco = Date.now();
  const found = new Map<string, Achado>();
  const falhos: Falho[] = [];
  const passos = data.modalidades.flatMap((modalidade) =>
    data.termos.map((termo) => ({ termo, modalidade })),
  );
  // Se a busca foi encurtada depois da última rodada, recomeça.
  const inicio = data.inicio < passos.length ? data.inicio : 0;
  let i = inicio;
  while (i < passos.length && (i === inicio || Date.now() - comeco < limiteMs)) {
    const passo = passos[i++]!;
    try {
      await pesquisarTermo(passo.termo, passo.modalidade, found);
    } catch (error) {
      falhos.push({ ...passo, erro: (error as Error).message });
    }
  }
  const proximo = i < passos.length ? i : 0;
  const completa = proximo === 0;

  // Grava antes do resgate: se o servidor cortar a rodada, nada do que foi achado se perde.
  let rows = linhasResultado(userId, data, found);
  let novos = await salvarResultados(supabase, userId, data, rows);
  if (data.buscaId) {
    await supabase
      .from("radar_buscas")
      .update({
        proximo_passo: proximo,
        ...(completa ? { ultima_execucao: new Date().toISOString() } : {}),
      })
      .eq("id", data.buscaId);
  }

  // Agente 5 · resgate: refaz os termos que falharam e tenta sinônimos.
  let resgate: Awaited<ReturnType<typeof import("@/lib/agente4.server").resgatarTermos>> | null =
    null;
  if (falhos.length) {
    const { resgatarTermos } = await import("@/lib/agente4.server");
    const prazo = Math.max(comeco + limiteMs, Date.now()) + FOLGA_RESGATE_MS;
    resgate = await resgatarTermos(supabase, userId, falhos, found, prazo);
    const jaSalvas = new Set(rows.map((r) => r.numero_controle_pncp));
    rows = linhasResultado(userId, data, found);
    const resgatadas = rows.filter((r) => !jaSalvas.has(r.numero_controle_pncp));
    novos += await salvarResultados(supabase, userId, data, resgatadas);
  }
  const falhas = falhos
    .filter((f) => resgate?.semSucesso.includes(rotuloFalho(f)))
    .map((f) => `${rotuloFalho(f)}: ${f.erro}`);

  await supabase.from("agente_eventos").insert({
    user_id: userId,
    agente: "radar",
    acao: "busca",
    descricao: `Buscou ${passos
      .slice(inicio, i)
      .map((p) => `${p.termo} (${modalidadeDe(p.modalidade).minusculo})`)
      .join(", ")} no PNCP: ${rows.length} contratações abertas, ${novos} novas.`,
    detalhes: {
      termos: data.termos,
      modalidades: data.modalidades,
      filtradas: found.size - rows.length,
      ufs: data.ufs,
      encontradas: rows.length,
      novas: novos,
      falhas,
      resgate,
    } as NonNullable<Json>,
  });

  return {
    encontradas: rows.length,
    novas: novos,
    falhas,
    resgate,
    proximo,
    completa,
  };
}

// ---------------------------------------------------------------------------
// Agente 2 · Análise: lê TR/aviso no PNCP, cria a oportunidade e faz a triagem
// ---------------------------------------------------------------------------

const TRIAGEM_PROMPT = `Você é um analista sênior de licitações públicas brasileiras (Lei 14.133/2021) de uma empresa revendedora de materiais (eletrônicos, informática, celulares, acessórios, ferragens, expediente).
Leia o documento (termo de referência, aviso de contratação direta ou edital) e os dados do PNCP e responda SOMENTE com um JSON válido, sem markdown, no formato:
{
  "resumo": "string curta",
  "extraido": {
    "local_entrega": "", "prazo_entrega_dias": "", "prazo_pagamento_dias": "", "garantia": "",
    "criterio_julgamento": "", "documentacao_exigida": ["..."], "exige_amostra": false,
    "penalidades": ["..."],
    "itens": [{"numero": 1, "especificacoes": "", "marca_modelo": ""}]
  },
  "favoraveis": ["..."],
  "atencao": ["..."],
  "riscos": [{"risco":"...","acao":"..."}],
  "triagem": {"cor": "verde|amarelo|vermelho", "motivo": "uma ou duas frases"}
}
Critérios da triagem:
- verde: produtos comuns de revenda, fáceis de cotar, prazo de entrega viável (10 dias ou mais), sem exigências fora do comum e valor que compense o frete.
- amarelo: dá para participar, mas há pontos a checar (prazo curto, especificação muito fechada, marca exigida, amostra, entrega distante, valor baixo).
- vermelho: não vale participar (serviço ou obra, exigência que uma revendedora não cumpre, prazo inviável, item muito específico ou valor irrisório).
Use "" ou [] quando a informação não constar. Escreva em português do Brasil.`;

type Triagem = "verde" | "amarelo" | "vermelho";
const WORSE: Record<Triagem, number> = { verde: 0, amarelo: 1, vermelho: 2 };
const worst = (a: Triagem, b: Triagem) => (WORSE[a] >= WORSE[b] ? a : b);

function parseJson(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end === -1) throw new Error("A IA não retornou uma análise estruturada.");
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  }
}

const toInt = (value: unknown) => {
  const n = parseInt(String(value ?? "").replace(/\D+/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export async function analisarCore(supabase: Db, userId: string, data: AnalisarInput) {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new Error("Serviço de IA não configurado.");

  const { data: res, error: resError } = await supabase
    .from("radar_resultados")
    .select("*")
    .eq("id", data.resultadoId)
    .single();
  if (resError || !res) throw new Error(resError?.message ?? "Resultado não encontrado.");
  if (res.opportunity_id)
    return { opportunityId: res.opportunity_id, triagem: null, jaExistia: true };

  const [compra, itens, arquivos] = await Promise.all([
    getCompra(res.orgao_cnpj, res.ano, res.sequencial),
    getItens(res.orgao_cnpj, res.ano, res.sequencial),
    getArquivos(res.orgao_cnpj, res.ano, res.sequencial).catch(() => []),
  ]);

  // Lê o primeiro PDF útil (TR > aviso > edital) direto do PNCP, sem passar pelo computador do usuário.
  let documento: { titulo: string; base64: string } | null = null;
  for (const arquivo of rankArquivos(arquivos).slice(0, 4)) {
    const base64 = await fetchPdfBase64(arquivo.url).catch(() => null);
    if (base64) {
      documento = { titulo: arquivo.titulo, base64 };
      break;
    }
  }

  const dadosPncp = {
    objeto: compra.objetoCompra,
    orgao: compra.orgaoEntidade?.razaoSocial,
    unidade: compra.unidadeOrgao?.nomeUnidade,
    municipio: `${compra.unidadeOrgao?.municipioNome}/${compra.unidadeOrgao?.ufSigla}`,
    valor_total_estimado: compra.valorTotalEstimado,
    fim_propostas: compra.dataEncerramentoProposta,
    modo_disputa: compra.modoDisputaNome,
    informacao_complementar: compra.informacaoComplementar,
    itens: itens.map((i) => ({
      numero: i.numeroItem,
      descricao: i.descricao,
      quantidade: i.quantidade,
      unidade: i.unidadeMedida,
      valor_unitario_estimado: i.valorUnitarioEstimado,
      beneficio: i.tipoBeneficioNome,
    })),
  };

  const content: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: `Dados da contratação no PNCP (${modalidadeDe(res.modalidade_id).nome}):\n${JSON.stringify(dadosPncp)}\n\n${
        documento
          ? `Documento anexado: ${documento.titulo}`
          : "Nenhum PDF legível foi publicado; use só os dados acima."
      }`,
    },
  ];
  if (documento) {
    content.push({
      type: "file",
      file: {
        filename: documento.titulo,
        file_data: `data:application/pdf;base64,${documento.base64}`,
      },
    });
  }

  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    signal: AbortSignal.timeout(90_000),
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "google/gemini-3.7-flash",
      messages: [
        { role: "system", content: TRIAGEM_PROMPT },
        { role: "user", content },
      ],
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`AI gateway error [${response.status}]: ${body}`);
    if (response.status === 429)
      throw new Error("Muitas requisições. Tente novamente em instantes.");
    if (response.status === 402)
      throw new Error("Créditos de IA insuficientes no espaço de trabalho.");
    throw new Error(`Falha ao analisar a contratação (${response.status}).`);
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const parsed = parseJson(payload.choices?.[0]?.message?.content ?? "");
  const extraido = (parsed["extraido"] ?? {}) as Record<string, unknown>;
  const triagemRaw = (parsed["triagem"] ?? {}) as { cor?: string; motivo?: string };

  // Regras fixas por cima da IA: prazo vencido ou muito próximo não pode sair verde.
  let cor: Triagem = (["verde", "amarelo", "vermelho"] as const).includes(triagemRaw.cor as Triagem)
    ? (triagemRaw.cor as Triagem)
    : "amarelo";
  const motivos = [triagemRaw.motivo ?? ""].filter(Boolean);
  const fim = compra.dataEncerramentoProposta
    ? new Date(compra.dataEncerramentoProposta).getTime()
    : null;
  if (fim != null) {
    const horas = (fim - Date.now()) / 36e5;
    if (horas <= 0) {
      cor = "vermelho";
      motivos.push("Prazo de propostas já encerrado.");
    } else if (horas < 24) {
      cor = worst(cor, "amarelo");
      motivos.push("Menos de 24 horas para enviar a proposta.");
    }
  }
  if (!itens.length) {
    cor = worst(cor, "amarelo");
    motivos.push("O PNCP não listou os itens.");
  }

  let nichoId = data.nichoId ?? null;
  if (!nichoId && res.busca_id) {
    const { data: busca } = await supabase
      .from("radar_buscas")
      .select("nicho_id")
      .eq("id", res.busca_id)
      .maybeSingle();
    nichoId = busca?.nicho_id ?? null;
  }
  const prazoEntrega = toInt(extraido["prazo_entrega_dias"]);
  const { data: opp, error: oppError } = await supabase
    .from("opportunities")
    .insert({
      user_id: userId,
      number: `${compra.numeroCompra}/${compra.anoCompra}`,
      agency: compra.orgaoEntidade?.razaoSocial ?? res.orgao_nome,
      uasg: compra.unidadeOrgao?.codigoUnidade ?? null,
      platform: compra.linkSistemaOrigem ? new URL(compra.linkSistemaOrigem).hostname : null,
      process_url: compra.linkSistemaOrigem ?? linkPncp(res.orgao_cnpj, res.ano, res.sequencial),
      published_at: compra.dataPublicacaoPncp ? compra.dataPublicacaoPncp.slice(0, 10) : null,
      dispute_at: compra.dataEncerramentoProposta,
      delivery_place:
        String(extraido["local_entrega"] ?? "") ||
        `${compra.unidadeOrgao?.municipioNome ?? ""}/${compra.unidadeOrgao?.ufSigla ?? ""}`,
      delivery_days: prazoEntrega,
      payment_days: toInt(extraido["prazo_pagamento_dias"]),
      estimated_value: compra.valorTotalEstimado,
      status: cor === "vermelho" ? "nao_participar" : "analise",
      traffic_light: cor,
      nicho_id: nichoId,
      origem: "radar_pncp",
      modalidade_id: res.modalidade_id,
      pncp_id: res.numero_controle_pncp,
      triagem_ia: cor,
      triagem_motivo: motivos.join(" "),
      notes: `Encontrada pelo Radar PNCP (termo "${res.termo_encontrado ?? ""}"). PNCP: ${linkPncp(res.orgao_cnpj, res.ano, res.sequencial)}\n\n${String(parsed["resumo"] ?? "")}`,
    })
    .select("id")
    .single();
  if (oppError || !opp)
    throw new Error(oppError?.message ?? "Não foi possível criar a oportunidade.");

  const specs = new Map<number, { especificacoes?: string; marca_modelo?: string }>();
  for (const item of (extraido["itens"] ?? []) as Array<Record<string, unknown>>) {
    const n = Number(item["numero"]);
    if (Number.isFinite(n))
      specs.set(n, item as { especificacoes?: string; marca_modelo?: string });
  }
  if (itens.length) {
    const { error } = await supabase.from("opportunity_items").insert(
      itens.map((i) => {
        const extra = specs.get(i.numeroItem);
        const marca = extra?.marca_modelo ? ` · Marca/modelo: ${extra.marca_modelo}` : "";
        return {
          user_id: userId,
          opportunity_id: opp.id,
          description: `Item ${i.numeroItem} · ${i.descricao} (${i.unidadeMedida})${marca}`.slice(
            0,
            1000,
          ),
          quantity: i.quantidade || 1,
          // Valor de referência do órgão: é o teto da proposta até termos o custo do fornecedor.
          proposed_price: i.valorUnitarioEstimado ?? 0,
        };
      }),
    );
    if (error) throw new Error(error.message);
  }

  await supabase.from("document_analyses").insert({
    user_id: userId,
    opportunity_id: opp.id,
    file_name: documento?.titulo ?? "Dados do PNCP (sem PDF legível)",
    summary: String(parsed["resumo"] ?? ""),
    favorable: (parsed["favoraveis"] ?? []) as NonNullable<Json>,
    attention: (parsed["atencao"] ?? []) as NonNullable<Json>,
    risks: (parsed["riscos"] ?? []) as NonNullable<Json>,
    extracted: extraido as NonNullable<Json>,
  });

  await supabase
    .from("radar_resultados")
    .update({ status: "importado", opportunity_id: opp.id })
    .eq("id", res.id);

  await supabase.from("agente_eventos").insert({
    user_id: userId,
    agente: "analise",
    acao: "triagem",
    descricao: `Analisou: ${modalidadeDe(res.modalidade_id).minusculo} ${compra.numeroCompra}/${compra.anoCompra} (${res.orgao_nome}) e classificou como ${cor}.`,
    opportunity_id: opp.id,
    detalhes: {
      pncp: res.numero_controle_pncp,
      cor,
      motivo: motivos.join(" "),
      documento: documento?.titulo ?? null,
      itens: itens.length,
    } as NonNullable<Json>,
  });

  // Sem nicho na busca: descobre pelo texto/IA para o agente 2 achar fornecedores.
  if (!nichoId) {
    const { preencherNichos } = await import("@/lib/agente2.server");
    await preencherNichos(supabase, userId, [opp.id]).catch(() => null);
  }

  return { opportunityId: opp.id, triagem: { cor, motivo: motivos.join(" ") }, jaExistia: false };
}
