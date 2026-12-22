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

// Agente 2 · Análise: lê TR/aviso no PNCP, cria a oportunidade e faz a triagem
export const radarAnalisar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => analisarSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { analisarCore } = await import("@/lib/agentes-core.server");
    return analisarCore(context.supabase, context.userId, data);
  });

// Agente 3 · cota agora uma oportunidade (prepara e, nas verdes com API configurada, envia)
export const agente2Cotar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ opportunityId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { cotarOportunidade } = await import("@/lib/agente2.server");
    return cotarOportunidade(context.supabase, context.userId, data.opportunityId, "Agente 3");
  });

// Agente 3 · define o nicho das oportunidades sem nicho (busca, texto ou IA)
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

// Radar automático: liga ou desliga (botão Iniciar/Parar na página Agentes)
export const radarAutomaticoDefinir = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ ligado: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("agentes_config").upsert(
      {
        user_id: context.userId,
        radar_automatico: data.ligado,
        ...(data.ligado ? { iniciado_em: new Date().toISOString() } : {}),
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);
    await context.supabase.from("agente_eventos").insert({
      user_id: context.userId,
      agente: "radar",
      acao: data.ligado ? "radar_iniciado" : "radar_parado",
      descricao: data.ligado
        ? "Radar automático iniciado: busca e análise a cada hora, das 8h às 16h (Manaus)."
        : "Radar automático parado.",
    });
    return { ligado: data.ligado };
  });

// Radar automático: um passo curto (a página chama em sequência enquanto está aberta)
// Com o radar ligado e dentro do horário, também busca; a análise (agente 2) roda sempre.
export const radarPasso = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ comBusca: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { dentroDoHorario, rodarPasso } = await import("@/lib/agentes-diario.server");
    const foraDoHorario = !dentroDoHorario();
    const r = await rodarPasso(context.supabase, context.userId, {
      orcamentoMs: 100_000,
      maxAnalises: 2,
      buscar: data.comBusca && !foraDoHorario,
    });
    return { foraDoHorario, ...r };
  });
