import { Link } from "@tanstack/react-router";
import { useMemo, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCopy, ShieldCheck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useUserId } from "@/hooks/use-user";
import { AGENTES, buildReport, validateDispensa, type Nivel } from "@/lib/agentes";
import { brl, dateTimeBR, pct, TRAFFIC, type TrafficKey } from "@/lib/domain";
import { logEvent, useRefreshAgents, type AgentData } from "./useAgentData";

const ICON: Record<Nivel, ReactNode> = {
  ok: <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" />,
  alerta: <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />,
  erro: <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />,
};

export function ValidacaoTab({ data }: { data: AgentData }) {
  const userId = useUserId();
  const refresh = useRefreshAgents();

  const statuses = useMemo(
    () =>
      data.opportunities.map((o) => {
        const fornecedoresNoNicho = o.nicho_id
          ? new Set(data.links.filter((l) => l.nicho_id === o.nicho_id).map((l) => l.fornecedor_id)).size
          : 0;
        return validateDispensa({
          opportunity: o,
          items: data.items.filter((i) => i.opportunity_id === o.id),
          cotacoes: data.cotacoes.filter((c) => c.opportunity_id === o.id),
          precos: data.precos,
          eventos: data.eventos,
          resultado: data.resultados.find((r) => r.opportunity_id === o.id) ?? null,
          suppliers: data.suppliers,
          fornecedoresNoNicho,
          minMargin: data.minMargin,
        });
      }),
    [data],
  );

  const ultimaBusca = data.eventos.find((e) => e.acao === "busca");
  const buscasAtrasadas = data.buscas.filter(
    (b) => b.ativo && (!b.ultima_execucao || Date.now() - new Date(b.ultima_execucao).getTime() > 24 * 36e5),
  );
  const contatos = data.cotacoes.filter((c) => c.status !== "rascunho").length;
  const respostas = data.cotacoes.filter((c) => c.status === "respondida").length;
  const verdes = statuses.filter((s) => s.opportunity.triagem_ia === "verde").length;
  const pendencias = statuses.reduce((n, s) => n + s.checagens.filter((c) => c.nivel !== "ok").length, 0) + buscasAtrasadas.length;

  const copiar = async () => {
    const texto = buildReport(statuses, data.buscas);
    await navigator.clipboard.writeText(texto);
    toast.success("Relatório copiado");
    if (userId) {
      await logEvent({
        userId,
        agente: "validador",
        acao: "relatorio",
        descricao: `Validou ${statuses.length} dispensas: ${verdes} verdes, ${contatos} contatos, ${respostas} respostas, ${pendencias} pendências.`,
        detalhes: { dispensas: statuses.length, verdes, contatos, respostas, pendencias },
      });
      refresh();
    }
  };

  const kpis = [
    { label: "Última busca no PNCP", value: ultimaBusca ? dateTimeBR(ultimaBusca.created_at) : "nunca" },
    { label: "Contratações encontradas", value: String(data.resultados.length) },
    { label: "Analisadas / verdes", value: `${statuses.length} / ${verdes}` },
    { label: "Fornecedores contatados", value: String(contatos) },
    { label: "Respostas de preço", value: String(respostas) },
    { label: "Pendências", value: String(pendencias) },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => (
          <div key={k.label} className="panel p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="mt-1 text-lg font-semibold">{k.value}</p>
          </div>
        ))}
      </div>

      <section className="panel space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="size-4" /> Conferência dos agentes 1 e 2
            </h2>
            <p className="text-sm text-muted-foreground">
              Ordenado pelo prazo das propostas. As dispensas com melhor margem aparecem no relatório.
            </p>
          </div>
          <Button onClick={copiar}>
            <ClipboardCopy className="size-4" /> Copiar relatório
          </Button>
        </div>
        {buscasAtrasadas.length > 0 && (
          <p className="flex items-start gap-2 text-sm">
            {ICON.alerta} Buscas sem rodar há mais de 24 horas: {buscasAtrasadas.map((b) => b.nome).join(", ")}.
          </p>
        )}
        {statuses.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma dispensa analisada pelos agentes ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-3">Processo</th>
                  <th className="py-2 pr-3">Encontrada</th>
                  <th className="py-2 pr-3">Contatos</th>
                  <th className="py-2 pr-3">Melhor preço</th>
                  <th className="py-2">Checagens</th>
                </tr>
              </thead>
              <tbody>
                {statuses.map((s) => {
                  const o = s.opportunity;
                  const cor = TRAFFIC[o.triagem_ia as TrafficKey];
                  return (
                    <tr key={o.id} className="border-b align-top">
                      <td className="py-2 pr-3">
                        <Link to="/oportunidades/$id" params={{ id: o.id }} className="font-medium text-primary hover:underline">
                          {cor?.emoji} {o.number}
                        </Link>
                        <p className="max-w-[220px] truncate text-xs text-muted-foreground">{o.agency}</p>
                        <p className="text-xs text-muted-foreground">até {dateTimeBR(o.dispute_at)}</p>
                      </td>
                      <td className="py-2 pr-3 text-xs">
                        {s.encontradaEm ? dateTimeBR(s.encontradaEm) : "—"}
                        {s.termo && <p className="text-muted-foreground">"{s.termo}"</p>}
                      </td>
                      <td className="py-2 pr-3 text-xs">
                        {s.enviadas} enviados
                        <br />
                        {s.respondidas} respostas
                      </td>
                      <td className="py-2 pr-3 text-xs">
                        {s.melhor ? (
                          <>
                            <p className="font-medium">{s.melhorFornecedor}</p>
                            <p>
                              {brl(s.melhor.total)} · margem {s.margem != null ? pct(s.margem) : "—"}
                            </p>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2">
                        <ul className="space-y-1 text-xs">
                          {s.checagens.map((c, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              {ICON[c.nivel]}
                              {c.texto}
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel space-y-3 p-5">
        <h2 className="font-semibold">Histórico dos agentes</h2>
        {data.eventos.length === 0 && <p className="text-sm text-muted-foreground">Sem atividade ainda.</p>}
        <ul className="space-y-2">
          {data.eventos.slice(0, 60).map((e) => (
            <li key={e.id} className="flex flex-wrap gap-x-3 text-sm">
              <span className="w-32 shrink-0 text-xs text-muted-foreground">{dateTimeBR(e.created_at)}</span>
              <span className="w-28 shrink-0 text-xs font-medium">{AGENTES[e.agente as keyof typeof AGENTES]?.curto ?? e.agente}</span>
              <span className="min-w-0 flex-1">{e.descricao}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
