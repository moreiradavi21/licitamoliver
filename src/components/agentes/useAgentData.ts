import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Máximo de linhas que o banco devolve por consulta. */
export const LIMITE_RESULTADOS = 1000;

export const AGENT_DATA_KEY = ["agent-data"] as const;

/** Tudo o que os três agentes precisam, numa só consulta. */
export function useAgentData() {
  return useQuery({
    queryKey: AGENT_DATA_KEY,
    queryFn: async () => {
      const [buscas, novos, tratados, opps, suppliers, links, cotacoes, precos, eventos, settings, profile, config] = await Promise.all([
        supabase.from("radar_buscas").select("*").order("created_at"),
        // Duas consultas: muitas novas não podem empurrar as incluídas para fora do limite.
        supabase.from("radar_resultados").select("*").eq("oculto", false).eq("status", "novo").order("created_at", { ascending: false }).limit(LIMITE_RESULTADOS),
        supabase.from("radar_resultados").select("*").eq("oculto", false).neq("status", "novo").order("created_at", { ascending: false }).limit(LIMITE_RESULTADOS),
        supabase.from("opportunities").select("*").not("triagem_ia", "is", null).is("archived_at", null).order("dispute_at", { ascending: true }),
        supabase.from("suppliers").select("*").order("legal_name"),
        supabase.from("fornecedores_nichos").select("*"),
        supabase.from("cotacoes").select("*").order("created_at"),
        supabase.from("cotacao_itens").select("*"),
        supabase.from("agente_eventos").select("*").order("created_at", { ascending: false }).limit(300),
        supabase.from("settings").select("*").maybeSingle(),
        supabase.from("profiles").select("company").maybeSingle(),
        supabase.from("agentes_config").select("*").maybeSingle(),
      ]);
      for (const r of [buscas, novos, tratados, opps, suppliers, links, cotacoes, precos, eventos]) if (r.error) throw r.error;
      const oppIds = (opps.data ?? []).map((o) => o.id);
      const items = oppIds.length
        ? await supabase.from("opportunity_items").select("*").in("opportunity_id", oppIds).order("created_at")
        : { data: [], error: null };
      if (items.error) throw items.error;
      return {
        buscas: buscas.data ?? [],
        resultados: [...(novos.data ?? []), ...(tratados.data ?? [])],
        opportunities: opps.data ?? [],
        items: items.data ?? [],
        suppliers: suppliers.data ?? [],
        links: links.data ?? [],
        cotacoes: cotacoes.data ?? [],
        precos: precos.data ?? [],
        eventos: eventos.data ?? [],
        minMargin: Number(settings.data?.min_margin ?? 8),
        goodMargin: Number(settings.data?.good_margin ?? 15),
        empresa: profile.data?.company ?? null,
        // Se a tabela ainda não existir (migração pendente), o radar aparece desligado.
        config: config.error ? null : config.data,
      };
    },
  });
}

export type AgentData = NonNullable<ReturnType<typeof useAgentData>["data"]>;

export function useRefreshAgents() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: AGENT_DATA_KEY });
    void qc.invalidateQueries({ queryKey: ["opportunities"] });
  };
}

export async function logEvent(e: {
  userId: string;
  agente: "radar" | "analise" | "fornecedores" | "validador" | "resgate";
  acao: string;
  descricao: string;
  opportunityId?: string | null;
  detalhes?: Record<string, unknown>;
}) {
  await supabase.from("agente_eventos").insert({
    user_id: e.userId,
    agente: e.agente,
    acao: e.acao,
    descricao: e.descricao,
    opportunity_id: e.opportunityId ?? null,
    detalhes: (e.detalhes ?? {}) as never,
  });
}
