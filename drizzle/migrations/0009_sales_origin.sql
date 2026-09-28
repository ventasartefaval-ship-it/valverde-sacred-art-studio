-- Columnas opcionales: los registros existentes mantienen sus datos sin atribuir un origen.
ALTER TABLE public.quotes ADD COLUMN sales_origin text CHECK (sales_origin IN ('Publicidad','Visita','Referido','Otro')), ADD COLUMN sales_origin_detail text;
ALTER TABLE public.projects ADD COLUMN sales_origin text CHECK (sales_origin IN ('Publicidad','Visita','Referido','Otro')), ADD COLUMN sales_origin_detail text;
-- Mantiene el origen de la cotización incluso al convertir desde una versión anterior.
CREATE FUNCTION public.copy_quote_sales_origin() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF NEW.quote_id IS NOT NULL THEN
  SELECT q.sales_origin, q.sales_origin_detail INTO NEW.sales_origin, NEW.sales_origin_detail
  FROM public.quotes q WHERE q.id=NEW.quote_id AND q.owner_user_id=NEW.owner_user_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER copy_quote_sales_origin BEFORE INSERT ON public.projects FOR EACH ROW EXECUTE FUNCTION public.copy_quote_sales_origin();
REVOKE ALL ON FUNCTION public.copy_quote_sales_origin() FROM PUBLIC, anon;
