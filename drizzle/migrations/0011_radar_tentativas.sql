-- Quantas vezes o agente 2 tentou analisar a dispensa e o último erro.
-- Depois de 3 tentativas ela sai da fila automática (fica em Novas para análise manual).
ALTER TABLE public.radar_resultados
  ADD COLUMN IF NOT EXISTS tentativas INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ultimo_erro TEXT;
