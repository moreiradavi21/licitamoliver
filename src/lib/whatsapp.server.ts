// Envio pela API oficial do WhatsApp Business (Cloud API da Meta ou parceiro 360dialog).
// Configuração por segredos do projeto no Lovable:
//   WHATSAPP_PROVIDER        "meta" (padrão) ou "360dialog"
//   WHATSAPP_TOKEN           token permanente (Meta) ou API key (360dialog)
//   WHATSAPP_PHONE_NUMBER_ID id do número na Meta (só para "meta")
//   WHATSAPP_TEMPLATE_NAME   nome do modelo aprovado (padrão "pedido_cotacao")
//   WHATSAPP_TEMPLATE_LANG   idioma do modelo (padrão "pt_BR")

const GRAPH_VERSION = "v23.0";

export function whatsappConfig() {
  const provider = (process.env["WHATSAPP_PROVIDER"] ?? "meta").toLowerCase();
  const token = process.env["WHATSAPP_TOKEN"];
  const phoneNumberId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
  const template = process.env["WHATSAPP_TEMPLATE_NAME"] || "pedido_cotacao";
  const language = process.env["WHATSAPP_TEMPLATE_LANG"] || "pt_BR";
  if (!token) return null;
  if (provider === "meta" && !phoneNumberId) return null;
  return { provider, token, phoneNumberId, template, language };
}

export type WhatsappConfig = NonNullable<ReturnType<typeof whatsappConfig>>;

/** Envia o modelo aprovado com os parâmetros do corpo. Devolve o id da mensagem. */
export async function enviarTemplate(cfg: WhatsappConfig, to: string, params: string[]) {
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: cfg.template,
      language: { code: cfg.language },
      components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }],
    },
  };
  const isMeta = cfg.provider !== "360dialog";
  const url = isMeta
    ? `https://graph.facebook.com/${GRAPH_VERSION}/${cfg.phoneNumberId}/messages`
    : "https://waba-v2.360dialog.io/messages";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (isMeta) headers["Authorization"] = `Bearer ${cfg.token}`;
  else headers["D360-API-KEY"] = cfg.token;

  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  const json = (await response.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string; code?: number };
  };
  if (!response.ok || !json.messages?.[0]?.id) {
    const msg = json.error?.message ?? `HTTP ${response.status}`;
    throw new Error(`WhatsApp: ${msg}${json.error?.code ? ` (código ${json.error.code})` : ""}`);
  }
  return json.messages[0].id;
}

/** Baixa um arquivo recebido (PDF, imagem, planilha…) pelo id da mídia. */
export async function baixarMidia(cfg: WhatsappConfig, mediaId: string) {
  const isMeta = cfg.provider !== "360dialog";
  const headers: Record<string, string> = isMeta
    ? { Authorization: `Bearer ${cfg.token}` }
    : { "D360-API-KEY": cfg.token };
  const infoUrl = isMeta
    ? `https://graph.facebook.com/${GRAPH_VERSION}/${mediaId}`
    : `https://waba-v2.360dialog.io/${mediaId}`;
  const info = (await (await fetch(infoUrl, { headers })).json()) as {
    url?: string;
    mime_type?: string;
  };
  if (!info.url) throw new Error("WhatsApp: mídia sem endereço de download");
  // Na 360dialog o download passa pelo próprio host deles.
  const url = isMeta
    ? info.url
    : info.url.replace("https://lookaside.fbsbx.com", "https://waba-v2.360dialog.io");
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`WhatsApp: falha ao baixar mídia (${response.status})`);
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    mime: info.mime_type ?? response.headers.get("content-type") ?? "",
  };
}

/**
 * Confere se o webhook veio mesmo do WhatsApp.
 * - 360dialog: não assina; o webhook é cadastrado com o cabeçalho X-Webhook-Token = WHATSAPP_VERIFY_TOKEN.
 * - Meta: assinatura X-Hub-Signature-256 com WHATSAPP_APP_SECRET.
 */
export async function webhookAutentico(body: string, headers: Headers) {
  const provider = (process.env["WHATSAPP_PROVIDER"] ?? "meta").toLowerCase();
  if (provider === "360dialog") {
    const token = process.env["WHATSAPP_VERIFY_TOKEN"];
    return !token || headers.get("x-webhook-token") === token;
  }
  const secret = process.env["WHATSAPP_APP_SECRET"];
  if (!secret) return true;
  const header = headers.get("x-hub-signature-256");
  if (!header?.startsWith("sha256=")) return false;
  const { createHmac, timingSafeEqual } = await import("node:crypto");
  const esperado = createHmac("sha256", secret).update(body, "utf8").digest();
  const recebido = Buffer.from(header.slice(7), "hex");
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}
