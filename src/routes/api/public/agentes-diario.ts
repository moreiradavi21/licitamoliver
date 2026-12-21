import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Rotina diária dos agentes. Chamada pelo job agendado do Lovable com o LOVABLE_CRON_SECRET.
export const Route = createFileRoute("/api/public/agentes-diario")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { rodarRotinaDiaria } = await import("@/lib/agentes-diario.server");
        const resumos = await rodarRotinaDiaria(supabaseAdmin);
        return Response.json({ ok: true, usuarios: resumos.length, resumos });
      },
    },
  },
});
