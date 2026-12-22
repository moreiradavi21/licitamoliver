-- Agente 4 · Resgate de buscas registra seus próprios eventos.
ALTER TABLE public.agente_eventos DROP CONSTRAINT IF EXISTS agente_eventos_agente_check;
ALTER TABLE public.agente_eventos
  ADD CONSTRAINT agente_eventos_agente_check
  CHECK (agente IN ('radar', 'fornecedores', 'validador', 'resgate'));
