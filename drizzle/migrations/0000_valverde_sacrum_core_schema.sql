-- Función util para updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============ profiles / settings ============
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY,
  email TEXT,
  display_name TEXT,
  workshop_name TEXT NOT NULL DEFAULT 'Valverde Sacrum',
  currency TEXT NOT NULL DEFAULT 'USD',
  indirect_percent NUMERIC(6,2) NOT NULL DEFAULT 12,
  valverde_multiplier NUMERIC(6,2) NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile select" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ sellers ============
CREATE TABLE public.sellers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  commission_rate NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (commission_rate >= 0 AND commission_rate <= 100),
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sellers TO authenticated;
GRANT ALL ON public.sellers TO service_role;
ALTER TABLE public.sellers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own sellers" ON public.sellers FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX sellers_owner_idx ON public.sellers (owner_user_id);
CREATE TRIGGER sellers_updated_at BEFORE UPDATE ON public.sellers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ clients ============
CREATE TABLE public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  code TEXT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  organization TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'Parroquia',
  interest TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'Nuevo contacto',
  last_contact DATE,
  next_follow_up DATE,
  notes TEXT NOT NULL DEFAULT '',
  seller_id UUID REFERENCES public.sellers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO authenticated;
GRANT ALL ON public.clients TO service_role;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own clients" ON public.clients FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX clients_owner_idx ON public.clients (owner_user_id);
CREATE INDEX clients_follow_up_idx ON public.clients (owner_user_id, next_follow_up);
CREATE TRIGGER clients_updated_at BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ contact_history ============
CREATE TABLE public.contact_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  channel TEXT NOT NULL DEFAULT 'WhatsApp',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_history TO authenticated;
GRANT ALL ON public.contact_history TO service_role;
ALTER TABLE public.contact_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own contact history" ON public.contact_history FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX contact_history_client_idx ON public.contact_history (client_id);

-- ============ molds ============
CREATE TABLE public.molds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  name TEXT NOT NULL,
  image TEXT NOT NULL DEFAULT '',
  sculpture TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  made_on DATE,
  cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  estimated_copies INTEGER NOT NULL DEFAULT 1 CHECK (estimated_copies >= 0),
  copies_made INTEGER NOT NULL DEFAULT 0 CHECK (copies_made >= 0),
  status TEXT NOT NULL DEFAULT 'Nuevo',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.molds TO authenticated;
GRANT ALL ON public.molds TO service_role;
ALTER TABLE public.molds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own molds" ON public.molds FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX molds_owner_idx ON public.molds (owner_user_id);
CREATE TRIGGER molds_updated_at BEFORE UPDATE ON public.molds FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ tech_sheets (fichas técnicas) ============
CREATE TABLE public.tech_sheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  name TEXT NOT NULL,
  size TEXT NOT NULL DEFAULT '',
  work_type TEXT NOT NULL DEFAULT 'Escultura',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  work_days NUMERIC(8,2) NOT NULL DEFAULT 0,
  finishing TEXT NOT NULL DEFAULT '',
  average_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  produced_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tech_sheets TO authenticated;
GRANT ALL ON public.tech_sheets TO service_role;
ALTER TABLE public.tech_sheets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own tech sheets" ON public.tech_sheets FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX tech_sheets_owner_idx ON public.tech_sheets (owner_user_id);
CREATE TRIGGER tech_sheets_updated_at BEFORE UPDATE ON public.tech_sheets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ artwork_models ============
CREATE TABLE public.artwork_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  name TEXT NOT NULL,
  size TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  mold_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  copies_made INTEGER NOT NULL DEFAULT 0,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  avg_work_days NUMERIC(8,2) NOT NULL DEFAULT 0,
  average_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  sale_prices JSONB NOT NULL DEFAULT '[]'::jsonb,
  production_days NUMERIC(8,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.artwork_models TO authenticated;
GRANT ALL ON public.artwork_models TO service_role;
ALTER TABLE public.artwork_models ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own artwork models" ON public.artwork_models FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX artwork_models_owner_idx ON public.artwork_models (owner_user_id);
CREATE TRIGGER artwork_models_updated_at BEFORE UPDATE ON public.artwork_models FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ suppliers ============
CREATE TABLE public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  code TEXT,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  supplies TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own suppliers" ON public.suppliers FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX suppliers_owner_idx ON public.suppliers (owner_user_id);
CREATE TRIGGER suppliers_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ quotes ============
CREATE TABLE public.quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  code TEXT,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  seller_id UUID REFERENCES public.sellers(id) ON DELETE SET NULL,
  work_name TEXT NOT NULL DEFAULT '',
  work_type TEXT NOT NULL DEFAULT 'Escultura',
  description TEXT NOT NULL DEFAULT '',
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  materials_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (materials_cost >= 0),
  labor_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (labor_cost >= 0),
  mold_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (mold_cost >= 0),
  other_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
  indirect_percent NUMERIC(6,2) NOT NULL DEFAULT 12,
  multiplier NUMERIC(6,2) NOT NULL DEFAULT 3,
  manual_price NUMERIC(14,2),
  advance_percent NUMERIC(6,2) NOT NULL DEFAULT 50,
  commission_percent NUMERIC(6,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Borrador',
  project_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quotes TO authenticated;
GRANT ALL ON public.quotes TO service_role;
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own quotes" ON public.quotes FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX quotes_owner_idx ON public.quotes (owner_user_id);
CREATE INDEX quotes_client_idx ON public.quotes (client_id);
CREATE TRIGGER quotes_updated_at BEFORE UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ quote_cost_items (estimación detallada) ============
CREATE TABLE public.quote_cost_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  quote_id UUID NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'Materiales',
  concept TEXT NOT NULL DEFAULT '',
  quantity NUMERIC(14,3) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'Unidad',
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  total NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quote_cost_items TO authenticated;
GRANT ALL ON public.quote_cost_items TO service_role;
ALTER TABLE public.quote_cost_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own quote items" ON public.quote_cost_items FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX quote_cost_items_quote_idx ON public.quote_cost_items (quote_id);

-- ============ projects ============
CREATE TABLE public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  code TEXT,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  quote_id UUID REFERENCES public.quotes(id) ON DELETE SET NULL,
  seller_id UUID REFERENCES public.sellers(id) ON DELETE SET NULL,
  mold_id UUID REFERENCES public.molds(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  image TEXT NOT NULL DEFAULT '',
  work_type TEXT NOT NULL DEFAULT 'Escultura',
  price NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  advance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (advance >= 0),
  start_date DATE,
  due_date DATE,
  promised_date DATE,
  status TEXT NOT NULL DEFAULT 'Presupuesto',
  phase TEXT NOT NULL DEFAULT 'Pendiente',
  commission_rate NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (commission_rate >= 0 AND commission_rate <= 100),
  estimated_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;
GRANT ALL ON public.projects TO service_role;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own projects" ON public.projects FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX projects_owner_idx ON public.projects (owner_user_id);
CREATE INDEX projects_client_idx ON public.projects (client_id);
CREATE INDEX projects_status_idx ON public.projects (owner_user_id, status);
CREATE TRIGGER projects_updated_at BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.quotes
  ADD CONSTRAINT quotes_project_fk FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

-- ============ customer_payments (múltiples abonos) ============
CREATE TABLE public.customer_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  code TEXT,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT 'Transferencia',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_payments TO authenticated;
GRANT ALL ON public.customer_payments TO service_role;
ALTER TABLE public.customer_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own customer payments" ON public.customer_payments FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX customer_payments_project_idx ON public.customer_payments (project_id);
CREATE INDEX customer_payments_date_idx ON public.customer_payments (owner_user_id, date);

-- ============ project_files (metadatos) ============
CREATE TABLE public.project_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'Foto',
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  storage_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_files TO authenticated;
GRANT ALL ON public.project_files TO service_role;
ALTER TABLE public.project_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own project files" ON public.project_files FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX project_files_project_idx ON public.project_files (project_id);

-- ============ delivery_records (entrega y garantía) ============
CREATE TABLE public.delivery_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  project_id UUID NOT NULL UNIQUE REFERENCES public.projects(id) ON DELETE CASCADE,
  date DATE,
  received_by TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'Entrega en taller',
  carrier TEXT NOT NULL DEFAULT '',
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  has_warranty BOOLEAN NOT NULL DEFAULT false,
  warranty_months INTEGER NOT NULL DEFAULT 0 CHECK (warranty_months >= 0),
  doc_originality BOOLEAN NOT NULL DEFAULT false,
  doc_warranty BOOLEAN NOT NULL DEFAULT false,
  doc_delivery_note BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_records TO authenticated;
GRANT ALL ON public.delivery_records TO service_role;
ALTER TABLE public.delivery_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own delivery records" ON public.delivery_records FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE TRIGGER delivery_records_updated_at BEFORE UPDATE ON public.delivery_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ production_steps ============
CREATE TABLE public.production_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  responsible TEXT NOT NULL DEFAULT '',
  planned_date DATE,
  done_date DATE,
  status TEXT NOT NULL DEFAULT 'Pendiente',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.production_steps TO authenticated;
GRANT ALL ON public.production_steps TO service_role;
ALTER TABLE public.production_steps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own production steps" ON public.production_steps FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX production_steps_project_idx ON public.production_steps (project_id, step_order);
CREATE TRIGGER production_steps_updated_at BEFORE UPDATE ON public.production_steps FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ cost_entries (gastos y materiales por obra) ============
CREATE TABLE public.cost_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  stage TEXT NOT NULL DEFAULT 'F. Otros',
  category TEXT NOT NULL DEFAULT 'Materiales',
  concept TEXT NOT NULL DEFAULT '',
  quantity NUMERIC(14,3) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'Unidad',
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  theoretical_quantity NUMERIC(14,3),
  waste_quantity NUMERIC(14,3),
  supplier TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  receipt TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cost_entries TO authenticated;
GRANT ALL ON public.cost_entries TO service_role;
ALTER TABLE public.cost_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own cost entries" ON public.cost_entries FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX cost_entries_project_idx ON public.cost_entries (project_id);
CREATE INDEX cost_entries_date_idx ON public.cost_entries (owner_user_id, date);
CREATE TRIGGER cost_entries_updated_at BEFORE UPDATE ON public.cost_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ labor_entries (mano de obra como costo) ============
CREATE TABLE public.labor_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  person TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'Trabajo artístico',
  stage TEXT NOT NULL DEFAULT 'D. Mano de obra',
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  quantity NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  unit TEXT NOT NULL DEFAULT 'Hora',
  rate NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (rate >= 0),
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.labor_entries TO authenticated;
GRANT ALL ON public.labor_entries TO service_role;
ALTER TABLE public.labor_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own labor entries" ON public.labor_entries FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX labor_entries_project_idx ON public.labor_entries (project_id);
CREATE TRIGGER labor_entries_updated_at BEFORE UPDATE ON public.labor_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ commission_payments (comisión comercial pagada) ============
CREATE TABLE public.commission_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  seller_id UUID NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT 'Transferencia',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.commission_payments TO authenticated;
GRANT ALL ON public.commission_payments TO service_role;
ALTER TABLE public.commission_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own commission payments" ON public.commission_payments FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX commission_payments_seller_idx ON public.commission_payments (seller_id);
CREATE INDEX commission_payments_project_idx ON public.commission_payments (project_id);

-- ============ materials / inventario ============
CREATE TABLE public.materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  material TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'Unidad',
  purchased_qty NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (purchased_qty >= 0),
  available_qty NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (available_qty >= 0),
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  supplier TEXT NOT NULL DEFAULT '',
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  min_stock NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.materials TO authenticated;
GRANT ALL ON public.materials TO service_role;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own materials" ON public.materials FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX materials_owner_idx ON public.materials (owner_user_id);
CREATE TRIGGER materials_updated_at BEFORE UPDATE ON public.materials FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Movimientos: diferencia compra (Entrada) de consumo real por proyecto (Salida)
CREATE TABLE public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  material_id UUID NOT NULL REFERENCES public.materials(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  type TEXT NOT NULL DEFAULT 'Entrada' CHECK (type IN ('Entrada', 'Salida')),
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(14,2),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_movements TO authenticated;
GRANT ALL ON public.inventory_movements TO service_role;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own inventory movements" ON public.inventory_movements FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX inventory_movements_material_idx ON public.inventory_movements (material_id, date);
CREATE INDEX inventory_movements_project_idx ON public.inventory_movements (project_id);

-- ============ supplier_purchases (cuentas por pagar) ============
CREATE TABLE public.supplier_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  code TEXT,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  concept TEXT NOT NULL DEFAULT '',
  total NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  paid NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (paid >= 0),
  due_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supplier_purchases TO authenticated;
GRANT ALL ON public.supplier_purchases TO service_role;
ALTER TABLE public.supplier_purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own supplier purchases" ON public.supplier_purchases FOR ALL TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX supplier_purchases_supplier_idx ON public.supplier_purchases (supplier_id);
CREATE INDEX supplier_purchases_due_idx ON public.supplier_purchases (owner_user_id, due_date);
CREATE TRIGGER supplier_purchases_updated_at BEFORE UPDATE ON public.supplier_purchases FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();