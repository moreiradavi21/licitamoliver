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
