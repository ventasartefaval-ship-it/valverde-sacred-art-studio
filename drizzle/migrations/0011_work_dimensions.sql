ALTER TABLE public.quotes ADD COLUMN dimensions text;
ALTER TABLE public.projects ADD COLUMN dimensions text;
CREATE FUNCTION public.copy_quote_dimensions() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF NEW.quote_id IS NOT NULL THEN
  SELECT q.dimensions INTO NEW.dimensions FROM public.quotes q WHERE q.id=NEW.quote_id AND q.owner_user_id=NEW.owner_user_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER copy_quote_dimensions BEFORE INSERT ON public.projects FOR EACH ROW EXECUTE FUNCTION public.copy_quote_dimensions();
REVOKE ALL ON FUNCTION public.copy_quote_dimensions() FROM PUBLIC, anon;
