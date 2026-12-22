-- Radar automático: o usuário liga com "Iniciar" e o agente 1 busca e analisa
-- sozinho das 8h às 16h (Manaus) até ele clicar em "Parar".
CREATE TABLE IF NOT EXISTS public.agentes_config (
  user_id UUID PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  radar_automatico BOOLEAN NOT NULL DEFAULT false,
  iniciado_em TIMESTAMPTZ,
  ultima_execucao TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agentes_config TO authenticated;
GRANT ALL ON public.agentes_config TO service_role;
ALTER TABLE public.agentes_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own agentes config" ON public.agentes_config;
CREATE POLICY "own agentes config" ON public.agentes_config FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP TRIGGER IF EXISTS trg_agentes_config_updated ON public.agentes_config;
CREATE TRIGGER trg_agentes_config_updated BEFORE UPDATE ON public.agentes_config
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
