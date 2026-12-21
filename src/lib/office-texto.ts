// Extrai o texto de .xlsx e .docx (que são arquivos zip com XML) sem dependências externas.

async function inflateRaw(data: Uint8Array) {
  const stream = new Blob([new Uint8Array(data)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Lê as entradas de um zip pelo diretório central. */
export async function lerZip(bytes: Uint8Array, filtro: (nome: string) => boolean) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Arquivo zip inválido");
  const total = view.getUint16(eocd + 10, true);
  let ptr = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const out = new Map<string, string>();
  for (let n = 0; n < total; n++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const metodo = view.getUint16(ptr + 10, true);
    const tamanho = view.getUint32(ptr + 20, true);
    const nomeLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const comLen = view.getUint16(ptr + 32, true);
    const local = view.getUint32(ptr + 42, true);
    const nome = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nomeLen));
    ptr += 46 + nomeLen + extraLen + comLen;
    if (!filtro(nome)) continue;
    const inicio = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const dados = bytes.subarray(inicio, inicio + tamanho);
    const conteudo = metodo === 0 ? dados : metodo === 8 ? await inflateRaw(dados) : null;
    if (conteudo) out.set(nome, decoder.decode(conteudo));
  }
  return out;
}

const semTags = (xml: string) =>
  xml
    .replace(/<\/w:p>|<\/row>|<w:br\/>/g, "\n")
    .replace(/<\/c>|<w:tab\/>/g, " | ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, " ");

export async function textoDocx(bytes: Uint8Array) {
  const files = await lerZip(bytes, (n) => n === "word/document.xml");
  return semTags(files.get("word/document.xml") ?? "");
}

export async function textoXlsx(bytes: Uint8Array) {
  const files = await lerZip(
    bytes,
    (n) => n === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n),
  );
  const shared = [
    ...(files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g),
  ].map((m) => semTags(m[1] ?? "").trim());
  const linhas: string[] = [];
  for (const [nome, xml] of files) {
    if (!nome.startsWith("xl/worksheets/")) continue;
    for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [...(row[1] ?? "").matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => {
        const attrs = c[1] ?? "";
        const v = (c[2] ?? "").match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? semTags(c[2] ?? "").trim();
        return /t="s"/.test(attrs) ? (shared[Number(v)] ?? "") : v;
      });
      if (cells.some((x) => x)) linhas.push(cells.join(" | "));
    }
  }
  return linhas.join("\n");
}
