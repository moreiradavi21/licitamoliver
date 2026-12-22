-- Radar pesquisa também pregões (6) e concorrências (4), além de dispensas (8).
-- As buscas e os resultados que já existem continuam como dispensa, com análise automática.
ALTER TABLE public.radar_buscas
  ADD COLUMN IF NOT EXISTS modalidades TEXT[] NOT NULL DEFAULT '{8}',
  ADD COLUMN IF NOT EXISTS excluir TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS so_materiais BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS analise_automatica BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS proximo_passo INT NOT NULL DEFAULT 0;
ALTER TABLE public.radar_resultados
  ADD COLUMN IF NOT EXISTS modalidade_id TEXT NOT NULL DEFAULT '8',
  ADD COLUMN IF NOT EXISTS analise_automatica BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS modalidade_id TEXT;
