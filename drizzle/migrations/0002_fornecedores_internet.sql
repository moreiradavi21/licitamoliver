-- Fornecedores encontrados na internet pelo agente 2 (Google)
ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS origem TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS google_place_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_suppliers_user_place
  ON public.suppliers(user_id, google_place_id) WHERE google_place_id IS NOT NULL;


-- Mensagens recebidas dos fornecedores pelo WhatsApp (webhook da API oficial)
CREATE TABLE IF NOT EXISTS public.whatsapp_mensagens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  cotacao_id UUID REFERENCES public.cotacoes(id) ON DELETE SET NULL,
  wa_message_id TEXT NOT NULL,
  de TEXT NOT NULL,
  tipo TEXT NOT NULL,
  texto TEXT,
  arquivo_nome TEXT,
  arquivo_tipo TEXT,
  leitura JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, wa_message_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_mensagens TO authenticated;
GRANT ALL ON public.whatsapp_mensagens TO service_role;
ALTER TABLE public.whatsapp_mensagens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own whatsapp messages" ON public.whatsapp_mensagens;
CREATE POLICY "own whatsapp messages" ON public.whatsapp_mensagens FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_mensagens_cotacao ON public.whatsapp_mensagens(cotacao_id);
