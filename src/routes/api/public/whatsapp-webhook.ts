import { createFileRoute } from "@tanstack/react-router";

type BgRequest = Request & { waitUntil?: (promise: Promise<unknown>) => void };

// Webhook da API oficial do WhatsApp: a Meta (ou a 360dialog) chama esta rota quando um fornecedor responde.
export const Route = createFileRoute("/api/public/whatsapp-webhook")({
  server: {
    handlers: {
      // Verificação do webhook no painel da Meta.
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const token = process.env["WHATSAPP_VERIFY_TOKEN"];
        if (
          token &&
          url.searchParams.get("hub.mode") === "subscribe" &&
          url.searchParams.get("hub.verify_token") === token
        ) {
          return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
        }
        return new Response("Forbidden", { status: 403 });
      },
      POST: async ({ request }) => {
        const body = await request.text();
        const { assinaturaValida } = await import("@/lib/whatsapp.server");
        if (!(await assinaturaValida(body, request.headers.get("x-hub-signature-256")))) {
          return new Response("Invalid signature", { status: 401 });
        }
        let payload: unknown;
        try {
          payload = JSON.parse(body);
        } catch {
          return new Response("Bad request", { status: 400 });
        }
        const execution = (async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { processarWebhook } = await import("@/lib/whatsapp-respostas.server");
          await processarWebhook(supabaseAdmin, payload as never);
        })().catch((error: unknown) => console.error("[whatsapp-webhook]", error));
        // Responde logo (a Meta reenvia se demorar) e termina o trabalho em segundo plano.
        const bg = request as BgRequest;
        if (bg.waitUntil) bg.waitUntil(execution);
        return new Response("OK", { status: 200 });
      },
    },
  },
});
