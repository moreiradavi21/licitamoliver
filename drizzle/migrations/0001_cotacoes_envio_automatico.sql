-- Envio automático das cotações (oportunidades verdes) pela API oficial do WhatsApp Business
ALTER TABLE public.cotacoes
  ADD COLUMN IF NOT EXISTS envio_automatico BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS wa_message_id TEXT,
  ADD COLUMN IF NOT EXISTS erro_envio TEXT;
