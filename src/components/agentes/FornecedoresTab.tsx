import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  PhoneOff,
  Send,
  Users,
  Wand2,
  Zap,
} from "lucide-react";
import { useNicheCatalog } from "@/components/NicheFields";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { agente2Cotar, agente2PreencherNichos, whatsappStatus } from "@/lib/agentes.functions";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useUserId } from "@/hooks/use-user";
import { ehDispensa, modalidadeDe } from "@/lib/modalidades";
import { supabase } from "@/integrations/supabase/client";
import {
  buildQuoteMessage,
  COTACAO_STATUS,
  rankSuppliers,
  summarizeQuotes,
  whatsappLink,
  whatsappNumber,
  type Cotacao,
  type Opportunity,
} from "@/lib/agentes";
import { brl, dateTimeBR, pct, TRAFFIC, type TrafficKey } from "@/lib/domain";
import { logEvent, useRefreshAgents, type AgentData } from "./useAgentData";

export function FornecedoresTab({ data }: { data: AgentData }) {
  const [incluirAmarelas, setIncluirAmarelas] = useState(false);
  const lista = data.opportunities.filter(
    (o) =>
      (o.triagem_ia === "verde" || (incluirAmarelas && o.triagem_ia === "amarelo")) &&
      o.status !== "nao_participar",
  );
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const atual = lista.find((o) => o.id === selecionada) ?? lista[0] ?? null;
  const refresh = useRefreshAgents();
  const preencher = useServerFn(agente2PreencherNichos);
  const tentou = useRef(false);
  // Oportunidades sem nicho: o agente descobre sozinho (busca, nomes dos nichos no texto ou IA).
  useEffect(() => {
    if (tentou.current || !data.opportunities.some((o) => !o.nicho_id)) return;
    tentou.current = true;
    preencher()
      .then((r) => {
        if (r.preenchidas) {
          toast.success(`Nicho definido em ${r.preenchidas} oportunidade(s).`);
          refresh();
        }
      })
      .catch(() => null);
  }, [data.opportunities, preencher, refresh]);

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <aside className="panel space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Oportunidades verdes</h2>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch checked={incluirAmarelas} onCheckedChange={setIncluirAmarelas} /> amarelas
          </label>
        </div>
        {lista.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhuma ainda. Analise oportunidades na aba do Radar.
          </p>
        )}
        <ul className="space-y-1">
          {lista.map((o) => {
            const cots = data.cotacoes.filter((c) => c.opportunity_id === o.id);
            const resp = cots.filter((c) => c.status === "respondida").length;
            return (
              <li key={o.id}>
                <button
                  className={`w-full rounded-md border p-3 text-left text-sm transition-colors ${atual?.id === o.id ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
                  onClick={() => setSelecionada(o.id)}
                >
                  <p className="font-medium">
                    {TRAFFIC[o.triagem_ia as TrafficKey]?.emoji}{" "}
                    {modalidadeDe(o.modalidade_id).curto} {o.number}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{o.agency}</p>
                  <p className="text-xs text-muted-foreground">
                    Propostas até {dateTimeBR(o.dispute_at)} · {cots.length} contatos · {resp}{" "}
                    respostas
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
      {atual ? (
        <Detalhe key={`${atual.id}-${atual.nicho_id ?? ""}`} data={data} opportunity={atual} />
      ) : (
        <div />
      )}
    </div>
  );
}

function Detalhe({ data, opportunity: o }: { data: AgentData; opportunity: Opportunity }) {
  const userId = useUserId();
  const refresh = useRefreshAgents();
  const items = data.items.filter((i) => i.opportunity_id === o.id);
  const cotacoes = data.cotacoes.filter((c) => c.opportunity_id === o.id);
  const precos = data.precos.filter((p) => cotacoes.some((c) => c.id === p.cotacao_id));
  const ranking = useMemo(
    () => rankSuppliers(o, data.suppliers, data.links),
    [o, data.suppliers, data.links],
  );
  const jaContatados = new Set(cotacoes.map((c) => c.supplier_id));
  const sugeridos = ranking.filter((r) => !jaContatados.has(r.supplier.id));
  const [marcados, setMarcados] = useState<Set<string>>(
    () =>
      new Set(
        sugeridos
          .filter((r) => r.phone)
          .slice(0, 5)
          .map((r) => r.supplier.id),
      ),
  );
  const [resposta, setResposta] = useState<Cotacao | null>(null);
  const resumo = summarizeQuotes(items, cotacoes, precos);
  const supplierName = (id: string) =>
    data.suppliers.find((s) => s.id === id)?.legal_name ?? "Fornecedor";
  const catalog = useNicheCatalog();
  const cotar = useServerFn(agente2Cotar);
  const statusFn = useServerFn(whatsappStatus);
  const { data: wa } = useQuery({
    queryKey: ["whatsapp-status"],
    queryFn: () => statusFn(),
    staleTime: 5 * 60 * 1000,
  });
  const [cotando, setCotando] = useState(false);

  const definirNicho = async (nichoId: string) => {
    const { error } = await supabase
      .from("opportunities")
      .update({ nicho_id: nichoId, subnicho_id: null, micro_nicho_id: null })
      .eq("id", o.id);
    if (error) toast.error(error.message);
    refresh();
  };

  const cotarAgora = async () => {
    setCotando(true);
    try {
      const r = await cotar({ data: { opportunityId: o.id } });
      if (r.enviadas) toast.success(`${r.enviadas} pedido(s) de cotação enviados pelo WhatsApp.`);
      else if (r.preparadas) toast.success(`${r.preparadas} mensagem(ns) prontas.`);
      if (r.aviso) toast.warning(r.aviso);
      if (r.falhas.length) toast.error(r.falhas.join(" · "));
      if (!r.enviadas && !r.preparadas && !r.aviso && !r.falhas.length)
        toast.info("Os melhores fornecedores já foram contatados.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCotando(false);
      refresh();
    }
  };

  const preparar = async () => {
    if (!userId) return;
    const escolhidos = ranking.filter((r) => marcados.has(r.supplier.id));
    if (!escolhidos.length) {
      toast.error("Marque ao menos um fornecedor.");
      return;
    }
    const rows = escolhidos.map((r) => ({
      user_id: userId,
      opportunity_id: o.id,
      supplier_id: r.supplier.id,
      mensagem: buildQuoteMessage({
        opportunity: o,
        items,
        supplier: r.supplier,
        empresa: data.empresa,
      }),
    }));
    const { error } = await supabase
      .from("cotacoes")
      .upsert(rows, { onConflict: "opportunity_id,supplier_id", ignoreDuplicates: true });
    if (error) {
      toast.error(error.message);
      return;
    }
    if (o.status === "analise" || o.status === "nova")
      await supabase.from("opportunities").update({ status: "cotando" }).eq("id", o.id);
    await logEvent({
      userId,
      agente: "fornecedores",
      acao: "mensagens_preparadas",
      descricao: `Preparou ${rows.length} pedidos de cotação para: ${modalidadeDe(o.modalidade_id).minusculo} ${o.number}.`,
      opportunityId: o.id,
      detalhes: { fornecedores: escolhidos.map((r) => r.supplier.legal_name) },
    });
    setMarcados(new Set());
    toast.success("Mensagens prontas. Revise e envie pelo WhatsApp.");
    refresh();
  };

  const salvarMensagem = async (c: Cotacao, mensagem: string) => {
    if (mensagem === c.mensagem) return;
    const { error } = await supabase.from("cotacoes").update({ mensagem }).eq("id", c.id);
    if (error) toast.error(error.message);
    refresh();
  };

  const marcarEnviada = async (c: Cotacao) => {
    if (!userId || c.status !== "rascunho") return;
    await supabase
      .from("cotacoes")
      .update({ status: "enviada", enviada_em: new Date().toISOString() })
      .eq("id", c.id);
    await logEvent({
      userId,
      agente: "fornecedores",
      acao: "contato",
      descricao: `Enviou pedido de cotação para ${supplierName(c.supplier_id)} (${modalidadeDe(o.modalidade_id).minusculo} ${o.number}) pelo WhatsApp.`,
      opportunityId: o.id,
      detalhes: { supplier_id: c.supplier_id },
    });
    refresh();
  };

  const mudarStatus = async (c: Cotacao, status: "sem_resposta" | "recusada") => {
    if (!userId) return;
    await supabase.from("cotacoes").update({ status }).eq("id", c.id);
    await logEvent({
      userId,
      agente: "fornecedores",
      acao: status,
      descricao: `${supplierName(c.supplier_id)} ${status === "recusada" ? "recusou" : "não respondeu"} a cotação: ${modalidadeDe(o.modalidade_id).minusculo} ${o.number}.`,
      opportunityId: o.id,
    });
    refresh();
  };

  const excluir = async (c: Cotacao) => {
    await supabase.from("cotacoes").delete().eq("id", c.id);
    refresh();
  };

  const aplicarMelhorPreco = async () => {
    if (!userId || !resumo.melhorPorItem.size) return;
    for (const item of items) {
      const best = resumo.melhorPorItem.get(item.id);
      if (!best) continue;
      await supabase
        .from("opportunity_items")
        .update({ unit_cost: best.preco, supplier_id: best.cotacao.supplier_id })
        .eq("id", item.id);
    }
    const fornecedores = [
      ...new Set([...resumo.melhorPorItem.values()].map((b) => b.cotacao.supplier_id)),
    ];
    await supabase
      .from("suppliers")
      .update({ ultima_cotacao: new Date().toISOString().slice(0, 10) })
      .in("id", fornecedores);
    await logEvent({
      userId,
      agente: "fornecedores",
      acao: "melhor_preco",
      descricao: `Aplicou o melhor preço de cada item em: ${modalidadeDe(o.modalidade_id).minusculo} ${o.number}${resumo.melhor ? ` (melhor fornecedor completo: ${supplierName(resumo.melhor.cotacao.supplier_id)}, ${brl(resumo.melhor.total)})` : ""}.`,
      opportunityId: o.id,
      detalhes: { total: resumo.melhor?.total ?? null, margem: resumo.margem },
    });
    toast.success("Custos atualizados na oportunidade.");
    refresh();
  };

  return (
    <div className="space-y-6">
      <section className="panel space-y-2 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-semibold">
              {TRAFFIC[o.triagem_ia as TrafficKey]?.emoji} {modalidadeDe(o.modalidade_id).curto} {o.number} · {o.agency}
            </h2>
            <p className="text-sm text-muted-foreground">
              Entrega em {o.delivery_place || "—"} · prazo{" "}
              {o.delivery_days ? `${o.delivery_days} dias` : "não informado"} · propostas até{" "}
              {dateTimeBR(o.dispute_at)} · referência {brl(resumo.receita)}
            </p>
            {o.triagem_motivo && <p className="mt-1 text-sm">{o.triagem_motivo}</p>}
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/oportunidades/$id" params={{ id: o.id }}>
              Abrir ficha
            </Link>
          </Button>
        </div>
        <ul className="list-inside list-disc text-sm text-muted-foreground">
          {items.map((i) => (
            <li key={i.id}>
              {i.description} · {Number(i.quantity).toLocaleString("pt-BR")} un · ref.{" "}
              {brl(i.proposed_price)}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-semibold">
            <Users className="size-4" /> Fornecedores sugeridos do nicho
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={cotarAgora} disabled={cotando}>
              {cotando ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />}
              {wa?.configurado && o.triagem_ia === "verde" && ehDispensa(o.modalidade_id)
                ? "Buscar fornecedores e enviar agora"
                : "Buscar fornecedores e preparar mensagens"}
            </Button>
            <Button size="sm" onClick={preparar} disabled={!marcados.size}>
              <Wand2 className="size-4" /> Preparar mensagens ({marcados.size})
            </Button>
          </div>
        </div>
        {!o.nicho_id && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/40 p-3 text-sm">
            <span className="text-warning">
              Esta oportunidade está sem nicho. Escolha o nicho para o agente achar os fornecedores:
            </span>
            <Select onValueChange={definirNicho}>
              <SelectTrigger className="w-56">
                <SelectValue placeholder="Escolher nicho" />
              </SelectTrigger>
              <SelectContent>
                {catalog.data?.niches.map((n) => (
                  <SelectItem key={n.id} value={n.id}>
                    {n.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {o.nicho_id && ranking.length === 0 && (
          <p className="text-sm text-warning">
            Nenhum fornecedor cadastrado neste nicho.{" "}
            <Link to="/fornecedores" className="underline">
              Cadastre fornecedores
            </Link>{" "}
            e volte aqui.
          </p>
        )}
        <div className="grid gap-2 md:grid-cols-2">
          {sugeridos.map((r) => (
            <label
              key={r.supplier.id}
              className="flex items-start gap-3 rounded-md border p-3 text-sm"
            >
              <Checkbox
                checked={marcados.has(r.supplier.id)}
                disabled={!r.phone}
                onCheckedChange={(v) =>
                  setMarcados((s) => {
                    const next = new Set(s);
                    if (v === true) next.add(r.supplier.id);
                    else next.delete(r.supplier.id);
                    return next;
                  })
                }
              />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{r.supplier.legal_name}</span>
                {r.sub && (
                  <Badge variant="secondary" className="ml-2">
                    subnicho
                  </Badge>
                )}
                <span className="block text-xs text-muted-foreground">
                  Preço {r.supplier.rating_price}/5 · resposta {r.supplier.rating_response}/5 ·{" "}
                  {r.supplier.avg_delivery_days
                    ? `${r.supplier.avg_delivery_days} dias`
                    : "prazo ?"}{" "}
                  ·{" "}
                  {r.phone
                    ? `WhatsApp ${r.supplier.whatsapp || r.supplier.telefone}`
                    : "sem WhatsApp cadastrado"}
                </span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="panel space-y-3 p-5">
        <h3 className="flex items-center gap-2 font-semibold">
          <MessageCircle className="size-4" /> Contatos e respostas
        </h3>
        {cotacoes.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum fornecedor contatado ainda.</p>
        )}
        {o.triagem_ia === "verde" && wa && !wa.configurado && (
          <p className="text-sm text-warning">
            Envio automático desligado: a API do WhatsApp Business ainda não foi configurada. Até
            lá, envie pelo botão de cada mensagem.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Revise cada mensagem. "Enviar no WhatsApp" abre a conversa com o texto pronto; a mensagem
          só sai quando você apertar enviar lá.
        </p>
        <div className="space-y-3">
          {cotacoes.map((c) => {
            const s = data.suppliers.find((x) => x.id === c.supplier_id);
            const phone = whatsappNumber(s?.whatsapp || s?.telefone);
            const st = COTACAO_STATUS[c.status];
            const total = resumo.porCotacao.find((q) => q.cotacao.id === c.id);
            return (
              <article key={c.id} className="space-y-2 rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {s?.legal_name}{" "}
                    <span className={`ml-2 rounded px-2 py-0.5 text-xs ${st?.className}`}>
                      {st?.label}
                    </span>
                    {c.enviada_em && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        enviada {dateTimeBR(c.enviada_em)}
                      </span>
                    )}
                    {s?.origem === "internet" && (
                      <Badge variant="outline" className="ml-2">
                        achado na internet
                      </Badge>
                    )}
                    {c.envio_automatico && (
                      <Badge variant="secondary" className="ml-2">
                        automático
                      </Badge>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {phone ? (
                      <Button
                        size="sm"
                        variant={c.status === "rascunho" ? "default" : "outline"}
                        asChild
                      >
                        <a
                          href={whatsappLink(phone, c.mensagem)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => marcarEnviada(c)}
                        >
                          <Send className="size-4" />{" "}
                          {c.status === "rascunho" ? "Enviar no WhatsApp" : "Abrir conversa"}
                        </a>
                      </Button>
                    ) : (
                      <Badge variant="outline">
                        <PhoneOff className="mr-1 size-3" /> sem WhatsApp
                      </Badge>
                    )}
                    {c.status !== "rascunho" && (
                      <Button size="sm" variant="outline" onClick={() => setResposta(c)}>
                        <CheckCircle2 className="size-4" /> Registrar resposta
                      </Button>
                    )}
                    {c.status === "enviada" && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => mudarStatus(c, "sem_resposta")}
                        >
                          Sem resposta
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => mudarStatus(c, "recusada")}
                        >
                          Recusou
                        </Button>
                      </>
                    )}
                    {c.status === "rascunho" && (
                      <Button size="sm" variant="ghost" onClick={() => excluir(c)}>
                        Remover
                      </Button>
                    )}
                  </div>
                </div>
                {c.erro_envio && (
                  <p className="text-xs text-destructive">
                    Falha no envio automático: {c.erro_envio}
                  </p>
                )}
                {c.status === "rascunho" && c.envio_automatico ? (
                  <p className="whitespace-pre-wrap rounded-md bg-muted/50 p-3 text-sm">
                    {c.mensagem}
                    <span className="mt-2 block text-xs text-muted-foreground">
                      Oportunidade verde: esta mensagem sai sozinha pela API do WhatsApp na próxima
                      rotina diária.
                    </span>
                  </p>
                ) : c.status === "rascunho" ? (
                  <Textarea
                    rows={8}
                    defaultValue={c.mensagem}
                    onBlur={(e) => salvarMensagem(c, e.target.value)}
                  />
                ) : (
                  total && (
                    <p className="text-sm">
                      Total {brl(total.total)} ({total.cobertos}/{items.length} itens)
                      {c.prazo_entrega_dias ? ` · entrega em ${c.prazo_entrega_dias} dias` : ""}
                      {c.observacoes ? ` · ${c.observacoes}` : ""}
                    </p>
                  )
                )}
              </article>
            );
          })}
        </div>
      </section>

      {resumo.porCotacao.length > 0 && (
        <section className="panel space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Comparativo de preços</h3>
            <Button size="sm" onClick={aplicarMelhorPreco}>
              Aplicar melhor preço nos itens
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-3">Item</th>
                  <th className="py-2 pr-3">Referência</th>
                  {resumo.porCotacao.map((q) => (
                    <th key={q.cotacao.id} className="py-2 pr-3">
                      {supplierName(q.cotacao.supplier_id)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const best = resumo.melhorPorItem.get(i.id);
                  return (
                    <tr key={i.id} className="border-b">
                      <td className="max-w-xs truncate py-2 pr-3" title={i.description}>
                        {i.description}
                      </td>
                      <td className="py-2 pr-3">{brl(i.proposed_price)}</td>
                      {resumo.porCotacao.map((q) => {
                        const p = data.precos.find(
                          (x) => x.cotacao_id === q.cotacao.id && x.opportunity_item_id === i.id,
                        );
                        const isBest = best && p && best.cotacao.id === q.cotacao.id;
                        return (
                          <td
                            key={q.cotacao.id}
                            className={`py-2 pr-3 ${isBest ? "font-semibold text-success" : ""}`}
                          >
                            {p ? brl(p.preco_unitario) : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
                <tr>
                  <td className="py-2 pr-3 font-medium">Total com frete</td>
                  <td className="py-2 pr-3">{brl(resumo.receita)}</td>
                  {resumo.porCotacao.map((q) => (
                    <td
                      key={q.cotacao.id}
                      className={`py-2 pr-3 font-medium ${resumo.melhor?.cotacao.id === q.cotacao.id ? "text-success" : ""}`}
                    >
                      {brl(q.total)}{" "}
                      {!q.completo && (
                        <span className="text-xs text-muted-foreground">(incompleto)</span>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          {resumo.margem != null && (
            <p
              className={`text-sm ${resumo.margem < data.minMargin ? "text-destructive" : resumo.margem < data.goodMargin ? "text-warning" : "text-success"}`}
            >
              Margem bruta estimada com o melhor fornecedor completo: {pct(resumo.margem)} sobre o
              valor de referência (antes de impostos).
            </p>
          )}
        </section>
      )}

      {resposta && (
        <RespostaDialog
          cotacao={resposta}
          data={data}
          items={items}
          onClose={() => setResposta(null)}
          opportunity={o}
        />
      )}
    </div>
  );
}

function RespostaDialog({
  cotacao,
  data,
  items,
  opportunity,
  onClose,
}: {
  cotacao: Cotacao;
  data: AgentData;
  items: AgentData["items"];
  opportunity: Opportunity;
  onClose: () => void;
}) {
  const userId = useUserId();
  const refresh = useRefreshAgents();
  const existentes = data.precos.filter((p) => p.cotacao_id === cotacao.id);
  const [precos, setPrecos] = useState<Record<string, string>>(() =>
    Object.fromEntries(existentes.map((p) => [p.opportunity_item_id, String(p.preco_unitario)])),
  );
  const [marcas, setMarcas] = useState<Record<string, string>>(() =>
    Object.fromEntries(existentes.map((p) => [p.opportunity_item_id, p.marca_modelo ?? ""])),
  );
  const [frete, setFrete] = useState(String(cotacao.frete ?? 0));
  const [prazo, setPrazo] = useState(cotacao.prazo_entrega_dias?.toString() ?? "");
  const [obs, setObs] = useState(cotacao.observacoes ?? "");
  const [saving, setSaving] = useState(false);
  const nome = data.suppliers.find((s) => s.id === cotacao.supplier_id)?.legal_name ?? "Fornecedor";

  const salvar = async () => {
    if (!userId) return;
    setSaving(true);
    try {
      const rows = items
        .map((i) => ({ item: i, preco: Number((precos[i.id] ?? "").replace(",", ".")) }))
        .filter(
          ({ item, preco }) =>
            (precos[item.id] ?? "").trim() !== "" && Number.isFinite(preco) && preco >= 0,
        )
        .map(({ item: i, preco }) => ({
          user_id: userId,
          cotacao_id: cotacao.id,
          opportunity_item_id: i.id,
          preco_unitario: preco,
          marca_modelo: marcas[i.id] || null,
        }));
      if (!rows.length) throw new Error("Informe o preço de ao menos um item.");
      const del = await supabase.from("cotacao_itens").delete().eq("cotacao_id", cotacao.id);
      if (del.error) throw del.error;
      const ins = await supabase.from("cotacao_itens").insert(rows);
      if (ins.error) throw ins.error;
      const upd = await supabase
        .from("cotacoes")
        .update({
          status: "respondida",
          respondida_em: new Date().toISOString(),
          frete: Number(frete.replace(",", ".")) || 0,
          prazo_entrega_dias: prazo ? Number(prazo) : null,
          observacoes: obs || null,
        })
        .eq("id", cotacao.id);
      if (upd.error) throw upd.error;
      await logEvent({
        userId,
        agente: "fornecedores",
        acao: "resposta",
        descricao: `${nome} respondeu a cotação da dispensa ${opportunity.number} (${rows.length}/${items.length} itens).`,
        opportunityId: opportunity.id,
        detalhes: { supplier_id: cotacao.supplier_id },
      });
      toast.success("Resposta registrada");
      refresh();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Resposta de {nome}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          {items.map((i) => (
            <div key={i.id} className="grid gap-2 sm:grid-cols-[1fr_120px_160px] sm:items-end">
              <p className="text-sm">
                {i.description}{" "}
                <span className="text-muted-foreground">
                  · {Number(i.quantity).toLocaleString("pt-BR")} un
                </span>
              </p>
              <div>
                <Label className="text-xs">Preço unit.</Label>
                <Input
                  inputMode="decimal"
                  value={precos[i.id] ?? ""}
                  onChange={(e) => setPrecos({ ...precos, [i.id]: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">Marca/modelo</Label>
                <Input
                  value={marcas[i.id] ?? ""}
                  onChange={(e) => setMarcas({ ...marcas, [i.id]: e.target.value })}
                />
              </div>
            </div>
          ))}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Frete total</Label>
              <Input inputMode="decimal" value={frete} onChange={(e) => setFrete(e.target.value)} />
            </div>
            <div>
              <Label>Prazo de entrega (dias)</Label>
              <Input
                type="number"
                min={0}
                value={prazo}
                onChange={(e) => setPrazo(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label>Observações (NF, validade, condições)</Label>
            <Textarea value={obs} onChange={(e) => setObs(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={salvar} disabled={saving}>
            Salvar resposta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
