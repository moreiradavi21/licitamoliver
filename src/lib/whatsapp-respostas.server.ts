// Agente 2 · lê as respostas dos fornecedores que chegam pelo webhook do WhatsApp.
// Se vier orçamento (texto, PDF, foto, Excel ou Word), a IA tira os preços por item, registra na cotação,
// e o fornecedor passa a fazer parte do nicho da dispensa para as próximas cotações.
import type { Db } from "@/lib/agentes-core.server";
import type { Json } from "@/integrations/supabase/types";
import { textoDocx, textoXlsx } from "@/lib/office-texto";
import { baixarMidia, whatsappConfig } from "@/lib/whatsapp.server";

interface WaMessage {
  from: string;
  id: string;
  type: string;
  text?: { body?: string };
  document?: { id: string; mime_type?: string; filename?: string; caption?: string };
  image?: { id: string; mime_type?: string; caption?: string };
}

interface WebhookPayload {
  entry?: Array<{ changes?: Array<{ value?: { messages?: WaMessage[] } }> }>;
}

/** DDD + 8 últimos dígitos: casa números com e sem o nono dígito. */
const chaveFone = (raw: string | null | undefined) => {
  let d = (raw ?? "").replace(/\D+/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  return d.length >= 10 ? `${d.slice(0, 2)}${d.slice(-8)}` : null;
};

const PROMPT = `Você lê respostas de fornecedores a um pedido de cotação de uma licitação.
Receberá a lista de itens pedidos (com número) e a resposta (texto ou arquivo: orçamento em PDF, foto, planilha ou documento).
Responda SOMENTE com JSON:
{"tem_orcamento": true|false, "itens": [{"numero": 1, "preco_unitario": 0.0, "marca_modelo": ""}], "frete": 0.0, "prazo_entrega_dias": null, "observacoes": ""}
Use o preço unitário em reais (número com ponto decimal). Só inclua itens com preço claro. Se a mensagem for só conversa (ex.: "vou ver e te retorno"), tem_orcamento=false.`;

async function lerOrcamento(conteudo: Array<Record<string, unknown>>) {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) return null;
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "google/gemini-3.7-flash",
      messages: [
        { role: "system", content: PROMPT },
        { role: "user", content: conteudo },
      ],
    }),
  });
  if (!response.ok) throw new Error(`IA ${response.status}`);
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = (payload.choices?.[0]?.message?.content ?? "").replace(/```json|```/gi, "");
  return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as {
    tem_orcamento?: boolean;
    itens?: Array<{ numero?: number; preco_unitario?: number; marca_modelo?: string }>;
    frete?: number;
    prazo_entrega_dias?: number | null;
    observacoes?: string;
  };
}

const toBase64 = (bytes: Uint8Array) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

export async function processarWebhook(supabase: Db, payload: WebhookPayload) {
  const mensagens = (payload.entry ?? []).flatMap((e) =>
    (e.changes ?? []).flatMap((c) => c.value?.messages ?? []),
  );
  for (const m of mensagens) {
    try {
      await processarMensagem(supabase, m);
    } catch (e) {
      console.error("[whatsapp] falha ao processar mensagem", m.id, e);
    }
  }
  return mensagens.length;
}

async function processarMensagem(supabase: Db, m: WaMessage) {
  const chave = chaveFone(m.from);
  if (!chave) return;
  // Telefones são guardados com máscara; compara só os dígitos (tabela pequena).
  const { data: suppliers } = await supabase
    .from("suppliers")
    .select("*")
    .or("whatsapp.not.is.null,telefone.not.is.null");
  const donos = (suppliers ?? []).filter(
    (s) => chaveFone(s.whatsapp) === chave || chaveFone(s.telefone) === chave,
  );
  for (const s of donos) {
    // Cotação mais recente enviada a este fornecedor.
    const { data: cot } = await supabase
      .from("cotacoes")
      .select("*")
      .eq("supplier_id", s.id)
      .in("status", ["enviada", "respondida", "sem_resposta"])
      .order("enviada_em", { ascending: false })
      .limit(1)
      .maybeSingle();
    const texto = m.text?.body ?? m.document?.caption ?? m.image?.caption ?? null;
    const midia = m.document ?? m.image ?? null;
    const { data: salva, error } = await supabase
      .from("whatsapp_mensagens")
      .insert({
        user_id: s.user_id,
        supplier_id: s.id,
        cotacao_id: cot?.id ?? null,
        wa_message_id: m.id,
        de: m.from,
        tipo: m.type,
        texto,
        arquivo_nome: m.document?.filename ?? null,
        arquivo_tipo: midia?.mime_type ?? null,
      })
      .select("id")
      .single();
    if (error || !salva) continue; // mensagem repetida pelo webhook
    if (!cot) continue;

    const { data: o } = await supabase
      .from("opportunities")
      .select("*")
      .eq("id", cot.opportunity_id)
      .single();
    const { data: items } = await supabase
      .from("opportunity_items")
      .select("*")
      .eq("opportunity_id", cot.opportunity_id)
      .order("created_at");
    if (!o || !items?.length) continue;
    const numeroDe = (desc: string, idx: number) =>
      Number(desc.match(/^Item (\d+)/)?.[1] ?? idx + 1);
    const lista = items
      .map(
        (i, idx) =>
          `${numeroDe(i.description, idx)}) ${i.description.replace(/^Item \d+ · /, "")} · ${i.quantity} un`,
      )
      .join("\n");

    const conteudo: Array<Record<string, unknown>> = [
      {
        type: "text",
        text: `Itens pedidos:\n${lista}\n\nMensagem do fornecedor: ${texto ?? "(sem texto)"}`,
      },
    ];
    const cfg = whatsappConfig();
    if (midia && cfg) {
      const { bytes, mime } = await baixarMidia(cfg, midia.id);
      const nome = (m.document?.filename ?? "").toLowerCase();
      if (mime.includes("pdf") || nome.endsWith(".pdf")) {
        conteudo.push({
          type: "file",
          file: {
            filename: nome || "orcamento.pdf",
            file_data: `data:application/pdf;base64,${toBase64(bytes)}`,
          },
        });
      } else if (mime.startsWith("image/")) {
        conteudo.push({
          type: "image_url",
          image_url: { url: `data:${mime};base64,${toBase64(bytes)}` },
        });
      } else if (mime.includes("spreadsheet") || nome.endsWith(".xlsx")) {
        conteudo.push({
          type: "text",
          text: `Planilha recebida:\n${(await textoXlsx(bytes)).slice(0, 30_000)}`,
        });
      } else if (mime.includes("wordprocessing") || nome.endsWith(".docx")) {
        conteudo.push({
          type: "text",
          text: `Documento recebido:\n${(await textoDocx(bytes)).slice(0, 30_000)}`,
        });
      } else if (mime.startsWith("text/") || nome.endsWith(".csv")) {
        conteudo.push({
          type: "text",
          text: `Arquivo recebido:\n${new TextDecoder().decode(bytes).slice(0, 30_000)}`,
        });
      }
    }
    if (!midia && !(texto && /\d/.test(texto))) continue; // conversa sem números: não tem orçamento

    const leitura = await lerOrcamento(conteudo);
    await supabase
      .from("whatsapp_mensagens")
      .update({ leitura: (leitura ?? {}) as NonNullable<Json> })
      .eq("id", salva.id);
    const precos = (leitura?.itens ?? []).filter((x) => Number(x.preco_unitario) > 0);
    if (!leitura?.tem_orcamento || !precos.length) continue;

    const rows = precos.flatMap((p) => {
      const item = items.find((i, idx) => numeroDe(i.description, idx) === Number(p.numero));
      return item
        ? [
            {
              user_id: s.user_id,
              cotacao_id: cot.id,
              opportunity_item_id: item.id,
              preco_unitario: Number(p.preco_unitario),
              marca_modelo: p.marca_modelo || null,
            },
          ]
        : [];
    });
    if (!rows.length) continue;
    await supabase
      .from("cotacao_itens")
      .upsert(rows, { onConflict: "cotacao_id,opportunity_item_id" });
    await supabase
      .from("cotacoes")
      .update({
        status: "respondida",
        respondida_em: new Date().toISOString(),
        frete: Number(leitura.frete) || cot.frete || 0,
        prazo_entrega_dias: leitura.prazo_entrega_dias ?? cot.prazo_entrega_dias,
        observacoes: [cot.observacoes, leitura.observacoes].filter(Boolean).join(" · ") || null,
      })
      .eq("id", cot.id);

    // O fornecedor passa a fazer parte do nicho/subnicho da dispensa: na próxima, ele é contatado direto.
    if (o.nicho_id) {
      const { data: link } = await supabase
        .from("fornecedores_nichos")
        .select("id")
        .eq("fornecedor_id", s.id)
        .eq("nicho_id", o.nicho_id)
        .limit(1)
        .maybeSingle();
      if (!link)
        await supabase.from("fornecedores_nichos").insert({
          fornecedor_id: s.id,
          nicho_id: o.nicho_id,
          subnicho_id: o.subnicho_id,
          micro_nicho_id: null,
        });
    }
    await supabase
      .from("suppliers")
      .update({
        ultima_cotacao: new Date().toISOString().slice(0, 10),
        rating_response: Math.max(s.rating_response, 4),
      })
      .eq("id", s.id);

    await supabase.from("agente_eventos").insert({
      user_id: s.user_id,
      agente: "fornecedores",
      acao: "resposta",
      descricao: `${s.legal_name} mandou orçamento pelo WhatsApp (${rows.length}/${items.length} itens) para a dispensa ${o.number}. Preços registrados${o.nicho_id ? " e fornecedor adicionado ao nicho" : ""}.`,
      opportunity_id: o.id,
      detalhes: { supplier_id: s.id, automatico: true, arquivo: m.document?.filename ?? m.type },
    });
  }
}
