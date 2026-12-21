import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { analisarSchema, buscarSchema } from "@/lib/agentes-schemas";

// Agente 1 · Radar PNCP: busca dispensas abertas pelos termos de um nicho
export const radarBuscar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => buscarSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { buscarCore } = await import("@/lib/agentes-core.server");
    return buscarCore(context.supabase, context.userId, data);
  });

// Agente 1 · Análise: lê TR/aviso no PNCP, cria a oportunidade e faz a triagem
export const radarAnalisar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => analisarSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { analisarCore } = await import("@/lib/agentes-core.server");
    return analisarCore(context.supabase, context.userId, data);
  });
