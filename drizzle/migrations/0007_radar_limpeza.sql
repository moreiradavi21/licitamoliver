-- Limpeza do radar: data do descarte e marca de "oculto" (fica só como registro para a
-- dispensa não voltar como nova nas próximas buscas).
ALTER TABLE public.radar_resultados
  ADD COLUMN IF NOT EXISTS descartado_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS oculto BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_radar_resultados_visiveis
  ON public.radar_resultados(user_id, status) WHERE NOT oculto;
