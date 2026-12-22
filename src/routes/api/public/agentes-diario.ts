import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

type CronRequest = Request & {
  waitUntil?: (promise: Promise<unknown>) => void;
};

// Radar automático dos agentes. Chamado a cada 10 minutos pelo job agendado do Lovable com o
// LOVABLE_CRON_SECRET; só trabalha das 8h às 16h (Manaus) para quem clicou em "Iniciar".
export const Route = createFileRoute("/api/public/agentes-diario")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;

        const execution = (async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { rodarRadarAutomatico } = await import("@/lib/agentes-diario.server");
          const out = await rodarRadarAutomatico(supabaseAdmin);
          console.log(
            out.foraDoHorario
              ? "[agentes-diario] Fora do horário (8h às 16h de Manaus): nada a fazer."
              : `[agentes-diario] Passo concluído para ${out.resumos.length} usuário(s).`,
          );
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
