import { createFileRoute } from "@tanstack/react-router";
import { Radar, ShieldCheck, Truck } from "lucide-react";
import { PageHeader } from "@/components/AppLayout";
import { FornecedoresTab } from "@/components/agentes/FornecedoresTab";
import { RadarTab } from "@/components/agentes/RadarTab";
import { useAgentData } from "@/components/agentes/useAgentData";
import { ValidacaoTab } from "@/components/agentes/ValidacaoTab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/agentes")({
  head: () => ({
    meta: [
      { title: "Agentes · Licita360" },
      { name: "description", content: "Radar de dispensas no PNCP, cotação com fornecedores e validação." },
    ],
  }),
  component: AgentesPage,
});

function AgentesPage() {
  const { data, isLoading, error } = useAgentData();
  return (
    <>
      <PageHeader
        title="Agentes"
        subtitle="1 · acha dispensas no PNCP e classifica · 2 · cota com fornecedores pelo WhatsApp · 3 · confere tudo e te informa · 4 · refaz com sinônimos as buscas que o PNCP derruba."
      />
      {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
      {data && (
        <Tabs defaultValue="radar" className="space-y-4">
          <TabsList>
            <TabsTrigger value="radar">
              <Radar className="mr-2 size-4" /> 1 · Radar PNCP
            </TabsTrigger>
            <TabsTrigger value="fornecedores">
              <Truck className="mr-2 size-4" /> 2 · Fornecedores
            </TabsTrigger>
            <TabsTrigger value="validacao">
              <ShieldCheck className="mr-2 size-4" /> 3 · Validação
            </TabsTrigger>
          </TabsList>
          <TabsContent value="radar">
            <RadarTab data={data} />
          </TabsContent>
          <TabsContent value="fornecedores">
            <FornecedoresTab data={data} />
          </TabsContent>
          <TabsContent value="validacao">
            <ValidacaoTab data={data} />
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}


