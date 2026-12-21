-- Agentes: 1) Radar PNCP, 2) Cotação com fornecedores, 3) Validação/relatório

-- Agente 1: buscas salvas por nicho (termos de pesquisa no PNCP)
CREATE TABLE public.radar_buscas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  nome TEXT NOT NULL CHECK (length(btrim(nome)) > 0),
  termos TEXT[] NOT NULL DEFAULT '{}',
  nicho_id UUID REFERENCES public.nichos(id) ON DELETE SET NULL,
  ufs TEXT[] NOT NULL DEFAULT '{}',
  valor_minimo NUMERIC CHECK (valor_minimo IS NULL OR valor_minimo >= 0),
  valor_maximo NUMERIC CHECK (valor_maximo IS NULL OR valor_maximo >= 0),
  ativo BOOLEAN NOT NULL DEFAULT true,
  ultima_execucao TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.radar_buscas TO authenticated;
GRANT ALL ON public.radar_buscas TO service_role;
ALTER TABLE public.radar_buscas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own radar searches" ON public.radar_buscas FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER trg_radar_buscas_updated BEFORE UPDATE ON public.radar_buscas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Dispensas encontradas pelo radar
CREATE TABLE public.radar_resultados (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  busca_id UUID REFERENCES public.radar_buscas(id) ON DELETE SET NULL,
  numero_controle_pncp TEXT NOT NULL,
  orgao_cnpj TEXT NOT NULL,
  ano INT NOT NULL,
  sequencial INT NOT NULL,
  titulo TEXT,
  objeto TEXT,
  orgao_nome TEXT,
  unidade_nome TEXT,
  uf TEXT,
  municipio TEXT,
  valor_estimado NUMERIC,
  data_publicacao TIMESTAMPTZ,
  data_fim_propostas TIMESTAMPTZ,
  link_sistema TEXT,
  termo_encontrado TEXT,
  status TEXT NOT NULL DEFAULT 'novo' CHECK (status IN ('novo', 'importado', 'descartado')),
  opportunity_id UUID REFERENCES public.opportunities(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, numero_controle_pncp)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.radar_resultados TO authenticated;
GRANT ALL ON public.radar_resultados TO service_role;
ALTER TABLE public.radar_resultados ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own radar results" ON public.radar_resultados FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER trg_radar_resultados_updated BEFORE UPDATE ON public.radar_resultados FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX idx_radar_resultados_user_status ON public.radar_resultados(user_id, status);

-- Oportunidades criadas pelo radar guardam a origem e a triagem da IA
ALTER TABLE public.opportunities
  ADD COLUMN origem TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN pncp_id TEXT,
  ADD COLUMN triagem_ia TEXT CHECK (triagem_ia IS NULL OR triagem_ia IN ('verde', 'amarelo', 'vermelho')),
  ADD COLUMN triagem_motivo TEXT;
CREATE INDEX idx_opportunities_pncp ON public.opportunities(user_id, pncp_id);

-- Agente 2: pedidos de cotação enviados a fornecedores
CREATE TABLE public.cotacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  opportunity_id UUID NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  canal TEXT NOT NULL DEFAULT 'whatsapp',
  mensagem TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'enviada', 'respondida', 'sem_resposta', 'recusada')),
  enviada_em TIMESTAMPTZ,
  respondida_em TIMESTAMPTZ,
  frete NUMERIC NOT NULL DEFAULT 0,
  prazo_entrega_dias INT,
  observacoes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (opportunity_id, supplier_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cotacoes TO authenticated;
GRANT ALL ON public.cotacoes TO service_role;
ALTER TABLE public.cotacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own quotes" ON public.cotacoes FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER trg_cotacoes_updated BEFORE UPDATE ON public.cotacoes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX idx_cotacoes_opp ON public.cotacoes(opportunity_id);

-- Preço respondido pelo fornecedor para cada item da dispensa
CREATE TABLE public.cotacao_itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  cotacao_id UUID NOT NULL REFERENCES public.cotacoes(id) ON DELETE CASCADE,
  opportunity_item_id UUID NOT NULL REFERENCES public.opportunity_items(id) ON DELETE CASCADE,
  preco_unitario NUMERIC NOT NULL CHECK (preco_unitario >= 0),
  marca_modelo TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cotacao_id, opportunity_item_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cotacao_itens TO authenticated;
GRANT ALL ON public.cotacao_itens TO service_role;
ALTER TABLE public.cotacao_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own quote items" ON public.cotacao_itens FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Agente 3: registro de tudo o que os agentes fizeram
CREATE TABLE public.agente_eventos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  agente TEXT NOT NULL CHECK (agente IN ('radar', 'fornecedores', 'validador')),
  acao TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  opportunity_id UUID REFERENCES public.opportunities(id) ON DELETE SET NULL,
  detalhes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agente_eventos TO authenticated;
GRANT ALL ON public.agente_eventos TO service_role;
ALTER TABLE public.agente_eventos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own agent events" ON public.agente_eventos FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX idx_agente_eventos_user_time ON public.agente_eventos(user_id, created_at DESC);
