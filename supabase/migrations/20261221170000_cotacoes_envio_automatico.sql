-- Envio automático das cotações (oportunidades verdes) pela API oficial do WhatsApp Business
ALTER TABLE public.cotacoes
  ADD COLUMN envio_automatico BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN wa_message_id TEXT,
  ADD COLUMN erro_envio TEXT;
