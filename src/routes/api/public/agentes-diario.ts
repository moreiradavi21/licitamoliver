import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

type CronRequest = Request & {
  waitUntil?: (promise: Promise<unknown>) => void;
};

// Rotina diária dos agentes. Chamada pelo job agendado do Lovable com o LOVABLE_CRON_SECRET.
export const Route = createFileRoute("/api/public/agentes-diario")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;

        const execution = (async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { rodarRotinaDiaria } = await import("@/lib/agentes-diario.server");
          const resumos = await rodarRotinaDiaria(supabaseAdmin);
          console.log(`[agentes-diario] Rotina concluída para ${resumos.length} usuário(s).`);
        })().catch((error: unknown) => {
          console.error("[agentes-diario] Falha na rotina em segundo plano:", error);
        });

        // Na publicação, waitUntil mantém a rotina ativa depois da resposta HTTP.
        // No preview em Node, a Promise iniciada acima continua normalmente.
        const cronRequest = request as CronRequest;
        if (cronRequest.waitUntil) cronRequest.waitUntil(execution);

        return Response.json({ ok: true, started: true }, { status: 202 });
      },
    },
  },
});
