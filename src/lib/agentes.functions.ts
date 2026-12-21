import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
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

// Agente 2 · cota agora uma oportunidade (prepara e, nas verdes com API configurada, envia)
export const agente2Cotar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ opportunityId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { cotarOportunidade } = await import("@/lib/agente2.server");
    return cotarOportunidade(context.supabase, context.userId, data.opportunityId, "Agente 2");
  });

// Agente 2 · define o nicho das oportunidades sem nicho (busca, texto ou IA)
export const agente2PreencherNichos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { preencherNichos } = await import("@/lib/agente2.server");
    return preencherNichos(context.supabase, context.userId);
  });

// Diz se a API do WhatsApp está configurada (sem expor segredos)
export const whatsappStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { whatsappConfig } = await import("@/lib/whatsapp.server");
    const cfg = whatsappConfig();
    return { configurado: !!cfg, provedor: cfg?.provider ?? null };
  });
