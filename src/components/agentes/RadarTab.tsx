import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Loader2, Pause, Pencil, Play, Plus, Radar, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useNicheCatalog } from "@/components/NicheFields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useUserId } from "@/hooks/use-user";
import { supabase } from "@/integrations/supabase/client";
import { radarAnalisar, radarAutomaticoDefinir, radarBuscar, radarPasso } from "@/lib/agentes.functions";
import type { RadarBusca } from "@/lib/agentes";
import { brl, dateTimeBR, TRAFFIC, type TrafficKey } from "@/lib/domain";
import { linkPncp } from "@/lib/pncp";
import { useRefreshAgents, type AgentData } from "./useAgentData";

const emptyForm = { nome: "", termos: "", nicho_id: "none", ufs: "", valor_minimo: "", valor_maximo: "", ativo: true };

const splitList = (value: string) =>
  [...new Set(value.split(/[,;\n]/).map((t) => t.trim()).filter((t) => t.length >= 2))];

export function RadarTab({ data }: { data: AgentData }) {
  const userId = useUserId();
  const refresh = useRefreshAgents();
  const catalog = useNicheCatalog();
  const buscar = useServerFn(radarBuscar);
  const analisar = useServerFn(radarAnalisar);
  const definirAutomatico = useServerFn(radarAutomaticoDefinir);
  const passo = useServerFn(radarPasso);
  const [ligando, setLigando] = useState(false);
  const [girando, setGirando] = useState<string | null>(null);
  const automatico = !!data.config?.radar_automatico;

  // Com o radar ligado e a página aberta, roda passos curtos em sequência (8h às 16h).
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  // Com a página aberta, roda passos curtos em sequência:
  // o agente 2 (Análise) analisa sempre o que está em "Novas"; o agente 1 (Radar) só busca
  // com o radar automático ligado, das 8h às 16h (Manaus).
  const [analise, setAnalise] = useState<string | null>(null);
  const automaticoRef = useRef(automatico);
  automaticoRef.current = automatico;
  useEffect(() => {
    let ativo = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const rodar = async () => {
      if (!ativo) return;
      const comBusca = automaticoRef.current;
      let espera = comBusca ? 15_000 : 60_000;
      try {
        setGirando(comBusca ? "Procurando…" : null);
        const r = await passo({ data: { comBusca } });
        if (comBusca)
          setGirando(
            r.foraDoHorario
              ? "Busca parada fora do horário (8h às 16h de Manaus). Volta sozinha no próximo dia útil."
              : r.buscou
                ? `Última busca: "${r.buscou}" (${r.novas} novas).`
                : "Buscas em dia. A próxima roda em alguns minutos.",
          );
        setAnalise(
          r.pendentes
            ? `Analisando sozinho: ${r.analisadas ? `acabou de analisar ${r.analisadas}, ` : ""}faltam ${r.pendentes}.`
            : r.analisadas
              ? `Analisou ${r.analisadas}. Nada mais na fila.`
              : "Nada na fila para analisar.",
        );
        if (r.pendentes) espera = 3_000;
        refreshRef.current();
      } catch (e) {
        setAnalise(`Rodada falhou: ${(e as Error).message}. Tentando de novo em 1 minuto.`);
        espera = 60_000;
      }
      if (ativo) timer = setTimeout(rodar, espera);
    };
    void rodar();
    return () => {
      ativo = false;
      if (timer) clearTimeout(timer);
    };
  }, [passo]);

  const alternarAutomatico = async () => {
    setLigando(true);
    try {
      await definirAutomatico({ data: { ligado: !automatico } });
      toast.success(automatico ? "Radar automático parado." : "Radar automático iniciado.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLigando(false);
      refresh();
    }
  };
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [filtro, setFiltro] = useState<"novo" | "importado" | "descartado">("novo");
  const [rodando, setRodando] = useState<string | null>(null);
  const [analisando, setAnalisando] = useState<Set<string>>(new Set());

  const nichoNome = (id: string | null) => catalog.data?.niches.find((n) => n.id === id)?.nome ?? null;
  const oppById = useMemo(() => new Map(data.opportunities.map((o) => [o.id, o])), [data.opportunities]);
  const visiveis = data.resultados.filter((r) => !r.oculto);
  const resultados = visiveis
    .filter((r) => r.status === filtro)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const contagem = (s: string) => visiveis.filter((r) => r.status === s).length;

  const save = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Sessão expirada");
      const termos = splitList(form.termos);
      if (!form.nome.trim()) throw new Error("Dê um nome à busca");
      if (!termos.length) throw new Error("Informe ao menos um termo de busca");
      const ufs = splitList(form.ufs.toUpperCase()).filter((u) => /^[A-Z]{2}$/.test(u));
      const payload = {
        user_id: userId,
        nome: form.nome.trim(),
        termos,
        nicho_id: form.nicho_id === "none" ? null : form.nicho_id,
        ufs,
        valor_minimo: form.valor_minimo ? Number(form.valor_minimo) : null,
        valor_maximo: form.valor_maximo ? Number(form.valor_maximo) : null,
        ativo: form.ativo,
      };
      const { error } = editing
        ? await supabase.from("radar_buscas").update(payload).eq("id", editing)
        : await supabase.from("radar_buscas").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Busca salva");
      setOpen(false);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = async (id: string) => {
    if (!confirm("Excluir esta busca? As dispensas já encontradas continuam na lista.")) return;
    const { error } = await supabase.from("radar_buscas").delete().eq("id", id);
    if (error) toast.error(error.message);
    refresh();
  };

  const rodar = async (b: RadarBusca) => {
    setRodando(b.id);
    try {
      const r = await buscar({
        data: {
          buscaId: b.id,
          termos: b.termos,
          ufs: b.ufs,
          valorMinimo: b.valor_minimo,
          valorMaximo: b.valor_maximo,
        },
      });
      toast.success(`${b.nome}: ${r.encontradas} dispensas abertas, ${r.novas} novas.`);
      if (r.resgate) {
        const sin = Object.entries(r.resgate.porSinonimo).map(([t, s]) => `"${t}" → ${s.join(", ")}`);
        const ok = [...r.resgate.repetidos, ...sin];
        if (ok.length)
          toast.info(`Agente 5 refez as buscas que o PNCP derrubou: ${ok.join("; ")}.`);
      }
      if (r.falhas.length) toast.warning(`Nem o agente 5 conseguiu pesquisar: ${r.falhas.join("; ")}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRodando(null);
      refresh();
    }
  };

  const rodarTodas = async () => {
    for (const b of data.buscas.filter((x) => x.ativo)) await rodar(b);
  };

  const analisarUm = async (id: string) => {
    setAnalisando((s) => new Set(s).add(id));
    try {
      const r = await analisar({ data: { resultadoId: id } });
      if (r.triagem) toast.success(`Incluída no site como ${TRAFFIC[r.triagem.cor as TrafficKey].emoji} ${r.triagem.cor}.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAnalisando((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
      refresh();
    }
  };

  const descartar = async (id: string) => {
    const { error } = await supabase.from("radar_resultados").update({ status: "descartado", descartado_em: new Date().toISOString() }).eq("id", id);
    if (error) toast.error(error.message);
    refresh();
  };

  const edit = (b?: RadarBusca) => {
    setEditing(b?.id ?? null);
    setForm(
      b
        ? {
            nome: b.nome,
            termos: b.termos.join(", "),
            nicho_id: b.nicho_id ?? "none",
            ufs: b.ufs.join(", "),
            valor_minimo: b.valor_minimo?.toString() ?? "",
            valor_maximo: b.valor_maximo?.toString() ?? "",
            ativo: b.ativo,
          }
        : emptyForm,
    );
    setOpen(true);
  };

  return (
    <div className="space-y-6">
      <section className="panel flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 font-semibold">
            Agente 1 · Radar automático
            <Badge variant={automatico ? "default" : "outline"}>{automatico ? "ligado" : "desligado"}</Badge>
          </h2>
          <p className="text-sm text-muted-foreground">
            Depois do Iniciar, o agente gira das 8h às 16h (Manaus): roda as buscas por nicho sem parar e analisa sozinho
            as dispensas novas. Vermelhas vão para Descartadas e saem do sistema depois de um dia útil; amarelas ficam em
            Incluídas por até 2 dias; verdes vão para o agente 3 (Fornecedores), que deixa as mensagens prontas. Novas
            que não foram analisadas saem da lista no dia seguinte.
          </p>
          {automatico && girando && (
            <p className="flex items-center gap-2 text-xs text-primary">
              <Loader2 className="size-3 animate-spin" /> {girando}
            </p>
          )}
          {data.config?.ultima_execucao && (
            <p className="text-xs text-muted-foreground">Última rodada: {dateTimeBR(data.config.ultima_execucao)}</p>
          )}
        </div>
        <Button onClick={alternarAutomatico} disabled={ligando} variant={automatico ? "outline" : "default"}>
          {ligando ? (
            <Loader2 className="size-4 animate-spin" />
          ) : automatico ? (
            <Pause className="size-4" />
          ) : (
            <Play className="size-4" />
          )}{" "}
          {automatico ? "Parar" : "Iniciar"}
        </Button>
      </section>

      <section className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Buscas por nicho</h2>
            <p className="text-sm text-muted-foreground">
              O agente procura no PNCP dispensas eletrônicas com propostas abertas que citem estes termos.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={rodarTodas} disabled={!!rodando || !data.buscas.some((b) => b.ativo)}>
              {rodando ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Rodar todas
            </Button>
            <Button onClick={() => edit()}>
              <Plus className="size-4" /> Nova busca
            </Button>
          </div>
        </div>
        {data.buscas.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Crie a primeira busca, por exemplo "Parafusos" com os termos parafuso, porca, arruela, bucha.
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.buscas.map((b) => (
            <article key={b.id} className="space-y-2 rounded-md border p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {b.nome} {!b.ativo && <Badge variant="outline">pausada</Badge>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {nichoNome(b.nicho_id) ?? "Sem nicho"} · {b.ufs.length ? b.ufs.join(", ") : "Todo o Brasil"}
                    {b.valor_minimo != null && ` · a partir de ${brl(b.valor_minimo)}`}
                    {b.valor_maximo != null && ` · até ${brl(b.valor_maximo)}`}
                  </p>
                </div>
                <div className="flex">
                  <Button size="icon" variant="ghost" title="Editar" onClick={() => edit(b)}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button size="icon" variant="ghost" title="Excluir" onClick={() => remove(b.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {b.termos.map((t) => (
                  <Badge key={t} variant="secondary">
                    {t}
                  </Badge>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Última execução: {b.ultima_execucao ? dateTimeBR(b.ultima_execucao) : "nunca"}</span>
                <Button size="sm" variant="outline" onClick={() => rodar(b)} disabled={!!rodando}>
                  {rodando === b.id ? <Loader2 className="size-4 animate-spin" /> : <Radar className="size-4" />} Buscar agora
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Dispensas encontradas · Agente 2 · Análise</h2>
            <p className="text-sm text-muted-foreground">
              O agente 2 analisa sozinho tudo o que cai aqui: lê o TR ou aviso direto do PNCP (nada é baixado no seu
              computador), cria a oportunidade com os itens, classifica em verde, amarelo ou vermelho e manda as verdes
              para o agente 3. Começa pelas de prazo mais curto.
            </p>
            {analise && (
              <p className="mt-1 flex items-center gap-2 text-xs text-primary">
                <Loader2 className="size-3 animate-spin" /> {analise}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {(["novo", "importado", "descartado"] as const).map((s) => (
              <Button key={s} size="sm" variant={filtro === s ? "default" : "outline"} onClick={() => setFiltro(s)}>
                {s === "novo" ? "Novas" : s === "importado" ? "Incluídas" : "Descartadas"} ({contagem(s)})
              </Button>
            ))}

          </div>
        </div>
        {resultados.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nada por aqui.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-3">Encontrada em</th>
                  <th className="py-2 pr-3">Objeto</th>
                  <th className="py-2 pr-3">Órgão</th>
                  <th className="py-2 pr-3">Valor estimado</th>
                  <th className="py-2 pr-3">Fim das propostas</th>
                  <th className="py-2 pr-3">Termo</th>
                  <th className="py-2 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {resultados.map((r) => {
                  const opp = r.opportunity_id ? oppById.get(r.opportunity_id) : null;
                  const cor = opp?.triagem_ia as TrafficKey | undefined;
                  return (
                    <tr key={r.id} className="border-b align-top">
                      <td className="py-2 pr-3 whitespace-nowrap text-xs">{dateTimeBR(r.created_at)}</td>
                      <td className="max-w-md py-2 pr-3">
                        <p className="font-medium">{r.titulo}</p>
                        <p className="line-clamp-2 text-xs text-muted-foreground">{r.objeto}</p>
                        {r.status === "novo" && r.tentativas >= 3 && (
                          <p className="mt-1 text-xs text-amber-500">
                            O agente 2 tentou 3 vezes e não conseguiu ({r.ultimo_erro ?? "sem resposta"}). Use "Analisar e
                            incluir" para tentar de novo.
                          </p>
                        )}
                        {opp?.triagem_motivo && cor && (
                          <p className={`mt-1 text-xs ${TRAFFIC[cor].className}`}>
                            {TRAFFIC[cor].emoji} {opp.triagem_motivo}
                          </p>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs">
                        {r.orgao_nome}
                        <br />
                        <span className="text-muted-foreground">
                          {r.municipio}/{r.uf}
                        </span>
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">{r.valor_estimado != null ? brl(r.valor_estimado) : "Sigiloso"}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">{dateTimeBR(r.data_fim_propostas)}</td>
                      <td className="py-2 pr-3">
                        <Badge variant="outline">{r.termo_encontrado}</Badge>
                      </td>
                      <td className="py-2">
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" title="Abrir no PNCP" asChild>
                            <a href={linkPncp(r.orgao_cnpj, r.ano, r.sequencial)} target="_blank" rel="noreferrer">
                              <ExternalLink className="size-4" />
                            </a>
                          </Button>
                          {r.status === "novo" && (
                            <>
                              <Button size="sm" onClick={() => analisarUm(r.id)} disabled={analisando.has(r.id)}>
                                {analisando.has(r.id) ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                                Analisar e incluir
                              </Button>
                              <Button size="icon" variant="ghost" title="Descartar" onClick={() => descartar(r.id)}>
                                <X className="size-4" />
                              </Button>
                            </>
                          )}
                          {opp && (
                            <Button size="sm" variant="outline" asChild>
                              <Link to="/oportunidades/$id" params={{ id: opp.id }}>
                                {cor ? TRAFFIC[cor].emoji : ""} Ver oportunidade
                              </Link>
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar busca" : "Nova busca"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Nome</Label>
              <Input value={form.nome} placeholder="Ex.: Celulares e acessórios" onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            </div>
            <div>
              <Label>Termos de busca (separe por vírgula)</Label>
              <Textarea
                value={form.termos}
                placeholder="celular, carregador, cabo usb, suporte para celular, fone de ouvido"
                onChange={(e) => setForm({ ...form, termos: e.target.value })}
              />
            </div>
            <div>
              <Label>Nicho das oportunidades criadas</Label>
              <Select value={form.nicho_id} onValueChange={(v) => setForm({ ...form, nicho_id: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem nicho</SelectItem>
                  {catalog.data?.niches.map((n) => (
                    <SelectItem key={n.id} value={n.id}>
                      {n.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">O agente 3 usa o nicho para escolher os fornecedores.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label>UFs (vazio = todas)</Label>
                <Input value={form.ufs} placeholder="MG, SP" onChange={(e) => setForm({ ...form, ufs: e.target.value })} />
              </div>
              <div>
                <Label>Valor mínimo</Label>
                <Input type="number" min={0} value={form.valor_minimo} onChange={(e) => setForm({ ...form, valor_minimo: e.target.value })} />
              </div>
              <div>
                <Label>Valor máximo</Label>
                <Input type="number" min={0} value={form.valor_maximo} onChange={(e) => setForm({ ...form, valor_maximo: e.target.value })} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={form.ativo} onCheckedChange={(v) => setForm({ ...form, ativo: v })} /> Incluir em "Rodar todas"
            </label>
          </div>
          <DialogFooter>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
