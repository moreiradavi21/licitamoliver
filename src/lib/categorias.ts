// Categorias prontas para o radar e os filtros de texto que evitam resultados sem utilidade
// para quem revende material (obras, serviços, palavras excluídas). Roda em qualquer lugar.
import { normalizar } from "@/lib/nichos";

export interface CategoriaPronta {
  nome: string;
  /** Nomes de nicho já existentes que servem para a categoria (evita criar nicho repetido). */
  nichos: string[];
  termos: string[];
  excluir: string[];
}

/** O PNCP pesquisa também na descrição dos itens, então os termos são nomes de produtos. */
export const CATEGORIAS: CategoriaPronta[] = [
  {
    nome: "Informática e eletrônicos",
    nichos: ["Informática", "Eletrônicos", "Informática e eletrônicos"],
    termos: ["notebook", "computador desktop", "impressora multifuncional", "monitor led", "ssd"],
    excluir: ["veículo", "veículos", "ambulância"],
  },
  {
    nome: "Materiais de escritório",
    nichos: ["Expediente", "Material de expediente", "Escritório", "Materiais de escritório"],
    termos: ["papel a4", "caneta esferográfica", "grampeador", "pasta suspensa", "toner"],
    excluir: ["veículo", "veículos"],
  },
  {
    nome: "Equipamentos de comunicação",
    nichos: ["Comunicação", "Telecomunicações", "Equipamentos de comunicação"],
    termos: ["rádio comunicador", "roteador", "switch 24 portas", "telefone ip", "access point"],
    excluir: ["veículo", "veículos", "publicidade", "radiodifusão"],
  },
  {
    nome: "Ferramentas e equipamentos",
    nichos: ["Ferramentas", "Ferramentas e equipamentos"],
    termos: ["furadeira", "parafusadeira", "esmerilhadeira", "chave de fenda", "alicate universal"],
    excluir: ["brinquedos", "ortopédica", "ortopédicos", "odontológicos"],
  },
  {
    nome: "Móveis e mobiliário",
    nichos: ["Móveis", "Mobiliário", "Móveis e mobiliário"],
    termos: [
      "cadeira giratória",
      "mesa de escritório",
      "armário de aço",
      "estante de aço",
      "longarina",
    ],
    excluir: ["veículo", "veículos", "cadeira de rodas"],
  },
  {
    nome: "Materiais de construção",
    nichos: ["Construção", "Material de construção", "Materiais de construção"],
    termos: ["cimento portland", "argamassa", "tinta acrílica", "tubo pvc", "tijolo"],
    excluir: ["cirurgia", "odontológicos", "ortopedia"],
  },
  {
    nome: "Eletrodomésticos",
    nichos: ["Eletrodomésticos"],
    termos: ["geladeira", "fogão", "micro-ondas", "ar condicionado split", "bebedouro"],
    excluir: ["veículo", "veículos"],
  },
];

const limpar = (texto: string) =>
  ` ${normalizar(texto)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/** Procura palavras ou expressões inteiras: "móveis" não bate com "imóveis". */
export function contemPalavra(texto: string, palavras: string[]) {
  const t = limpar(texto);
  return palavras.some((p) => p.trim() && t.includes(limpar(p)));
}

const COMPRA =
  /\b(aquisic\w*|compras? de|fornecimento de (materia\w*|equipamento\w*|ferramenta\w*|move\w*|mobiliario\w*|genero\w*|produto\w*|insumo\w*)|materia(l|is) (de|para)|materiais)\b/;
const SERVICO =
  /\b(obras?|reformas?|servicos?|engenharia|construcao d[aeo]s?|empreitada|pavimentacao|manutenc\w*|locacao|concessao|permissao de uso|credenciamento|execucao|restauracao|ampliacao)\b/;

/** Objeto de obra ou serviço, sem sinal de compra de material. Na dúvida, devolve false. */
export function pareceServico(objeto: string) {
  const t = limpar(objeto.replace(/^\s*\[[^\]]*\]\s*-?/, ""));
  // "Obra com fornecimento de materiais" continua sendo obra.
  const semFornecimento = t.replace(/ com (o )?fornecimento de \w+/g, " ");
  return SERVICO.test(t) && !COMPRA.test(semFornecimento);
}
