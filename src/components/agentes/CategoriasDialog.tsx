import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useNicheCatalog } from "@/components/NicheFields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUserId } from "@/hooks/use-user";
import { supabase } from "@/integrations/supabase/client";
import type { RadarBusca } from "@/lib/agentes";
import { CATEGORIAS } from "@/lib/categorias";
import { MODALIDADE_IDS } from "@/lib/modalidades";
import { normalizar } from "@/lib/nichos";

const igual = (a: string, b: string) => normalizar(a).trim() === normalizar(b).trim();

/** Cria de uma vez as buscas das categorias prontas (dispensas, pregões e concorrências). */
export function CategoriasDialog({
  open,
  onOpenChange,
  buscas,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  buscas: RadarBusca[];
  onCreated: () => void;
}) {
  const userId = useUserId();
  const catalog = useNicheCatalog();
  const [desmarcadas, setDesmarcadas] = useState<Set<string>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const existe = (nome: string) => buscas.some((b) => igual(b.nome, nome));
  const escolhidas = CATEGORIAS.filter((c) => !existe(c.nome) && !desmarcadas.has(c.nome));

  const criar = async () => {
    if (!userId || !catalog.data) return;
    setSalvando(true);
    try {
      const linhas = [];
      for (const c of escolhidas) {
        // Usa o nicho que já tem fornecedores, se houver um com nome parecido.
        let nicho = catalog.data.niches.find((n) => c.nichos.some((nome) => igual(n.nome, nome)));
        if (!nicho) {
          const { data, error } = await supabase
            .from("nichos")
            .insert({ user_id: userId, nome: c.nome })
            .select("*")
            .single();
          if (error) throw error;
          nicho = data;
        }
        linhas.push({
          user_id: userId,
          nome: c.nome,
          termos: c.termos,
          excluir: c.excluir,
          nicho_id: nicho.id,
          modalidades: MODALIDADE_IDS,
          so_materiais: true,
          analise_automatica: false,
        });
      }
      const { error } = await supabase.from("radar_buscas").insert(linhas);
      if (error) throw error;
      toast.success(`${linhas.length} categoria(s) adicionadas ao radar.`);
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSalvando(false);
      void catalog.refetch();
      onCreated();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Adicionar categorias prontas</DialogTitle>
          <DialogDescription>
            Cada categoria vira uma busca em dispensas, pregões e concorrências de todo o Brasil,
            sem obras e serviços. A análise por IA fica manual, para não gastar créditos com tudo o
            que aparecer; dá para mudar editando a busca.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {CATEGORIAS.map((c) => {
            const ja = existe(c.nome);
            return (
              <label key={c.nome} className="flex items-start gap-3 rounded-md border p-3 text-sm">
                <Checkbox
                  className="mt-0.5"
                  disabled={ja}
                  checked={ja || !desmarcadas.has(c.nome)}
                  onCheckedChange={(v) =>
                    setDesmarcadas((s) => {
                      const next = new Set(s);
                      if (v === true) next.delete(c.nome);
                      else next.add(c.nome);
                      return next;
                    })
                  }
                />
                <span>
                  <span className="font-medium">{c.nome}</span>
                  {ja && <span className="text-xs text-muted-foreground"> · já adicionada</span>}
                  <span className="block text-xs text-muted-foreground">{c.termos.join(", ")}</span>
                </span>
              </label>
            );
          })}
        </div>
        <DialogFooter>
          <Button onClick={criar} disabled={salvando || !escolhidas.length || !catalog.data}>
            {salvando && <Loader2 className="size-4 animate-spin" />} Adicionar {escolhidas.length}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
