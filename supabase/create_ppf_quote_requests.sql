-- Tabla de solicitudes recibidas desde el Portal Cliente 3D (/configurador)
-- Ejecutar en Supabase SQL Editor para sincronizar solicitudes entre dispositivos

CREATE TABLE IF NOT EXISTS public.ppf_quote_requests (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  vehicle_name TEXT NOT NULL,
  vehicle_brand TEXT NOT NULL,
  vehicle_year INTEGER,
  license_plate TEXT,
  panel_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  panel_names JSONB NOT NULL DEFAULT '[]'::jsonb,
  material_grade TEXT NOT NULL DEFAULT 'PREMIUM',
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL,
  client_email TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices útiles para el backoffice
CREATE INDEX IF NOT EXISTS idx_ppf_quote_requests_status
  ON public.ppf_quote_requests (status);
CREATE INDEX IF NOT EXISTS idx_ppf_quote_requests_created_at
  ON public.ppf_quote_requests (created_at DESC);

-- RLS: permite que clientes públicos envíen solicitudes desde /configurador
-- y que el backoffice las lea/actualice
ALTER TABLE public.ppf_quote_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon insert quote requests" ON public.ppf_quote_requests;
CREATE POLICY "Allow anon insert quote requests"
  ON public.ppf_quote_requests
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon select quote requests" ON public.ppf_quote_requests;
CREATE POLICY "Allow anon select quote requests"
  ON public.ppf_quote_requests
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow anon update quote requests" ON public.ppf_quote_requests;
CREATE POLICY "Allow anon update quote requests"
  ON public.ppf_quote_requests
  FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon delete quote requests" ON public.ppf_quote_requests;
CREATE POLICY "Allow anon delete quote requests"
  ON public.ppf_quote_requests
  FOR DELETE
  TO anon, authenticated
  USING (true);

