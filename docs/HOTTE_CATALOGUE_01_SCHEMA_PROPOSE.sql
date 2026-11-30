-- HOTTE-CATALOGUE-01: migration candidate, no seeded gifts.
BEGIN;
-- Exclusively digital; refuse migration if incompatible offers already exist.
ALTER TABLE public.hotte_author_offers ADD CONSTRAINT hotte_offers_digital_only CHECK(medium='numerique' AND delivery IN ('','numerique_autorise') AND state_text IN ('EPUB','PDF','EPUB et PDF','Autre format numérique'));
CREATE TABLE public.hotte_catalogue (
 offer_id bigint PRIMARY KEY REFERENCES public.hotte_author_offers(id),
 visible boolean NOT NULL DEFAULT false,
 condition_code text NOT NULL CHECK(condition_code='numerique'),
 include_cover boolean NOT NULL DEFAULT false,
 title text NOT NULL, author text NOT NULL, medium text NOT NULL CHECK(medium='numerique'),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 file_format text NOT NULL CHECK(file_format IN ('EPUB','PDF','EPUB et PDF','Autre format numérique')),
 cover_url text NOT NULL DEFAULT '' CHECK(cover_url='' OR (char_length(cover_url)<=1000 AND cover_url ~ '^https://[^/@?#[:space:]]+(/[^@?#[:space:]]*)?$')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>=1),
 published_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((medium='numerique')=(condition_code='numerique')),
 CHECK(NOT visible OR published_at IS NOT NULL)
);
ALTER TABLE public.hotte_catalogue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hotte_catalogue FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.hotte_catalogue TO anon,authenticated;
GRANT INSERT(offer_id,visible,condition_code,include_cover) ON public.hotte_catalogue TO authenticated;
GRANT UPDATE(visible,condition_code,include_cover) ON public.hotte_catalogue TO authenticated;
CREATE POLICY hotte_catalogue_visible ON public.hotte_catalogue FOR SELECT TO anon,authenticated
 USING(visible AND (now() AT TIME ZONE 'Europe/Paris')::date >= DATE '2026-12-01');
CREATE POLICY hotte_catalogue_admin_read ON public.hotte_catalogue FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY hotte_catalogue_admin_insert ON public.hotte_catalogue FOR INSERT TO authenticated WITH CHECK((SELECT private.is_admin()));
CREATE POLICY hotte_catalogue_admin_update ON public.hotte_catalogue FOR UPDATE TO authenticated USING((SELECT private.is_admin())) WITH CHECK((SELECT private.is_admin()));
CREATE FUNCTION private.hotte_catalogue_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE src public.hotte_author_offers%ROWTYPE;
BEGIN
 IF NOT private.is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'ADMIN requis' USING ERRCODE='42501'; END IF;
 SELECT * INTO src FROM public.hotte_author_offers WHERE id=NEW.offer_id AND status='valide' AND medium='numerique' AND rights_ok AND delivery='numerique_autorise';
 IF NOT FOUND THEN RAISE EXCEPTION 'Proposition non validée' USING ERRCODE='23514'; END IF;
 NEW.title:=src.title; NEW.author:=src.author; NEW.medium:=src.medium; NEW.quantity:=src.quantity; NEW.file_format:=src.state_text;
 IF NEW.include_cover THEN
   IF NOT src.visual_ok OR src.cover_url='' OR src.cover_url !~ '^https://[^/@?#[:space:]]+(/[^@?#[:space:]]*)?$' THEN
      RAISE EXCEPTION 'Couverture publique non qualifiée' USING ERRCODE='23514';
   END IF;
   NEW.cover_url:=src.cover_url;
 ELSE NEW.cover_url:=''; END IF;
 IF TG_OP='UPDATE' THEN
   NEW.revision:=OLD.revision+1; NEW.published_at:=OLD.published_at;
   IF NEW.visible AND NOT OLD.visible THEN NEW.published_at:=now(); END IF;
 ELSIF NEW.visible THEN NEW.published_at:=now();
 END IF;
 NEW.updated_at:=now();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.hotte_catalogue_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER hotte_catalogue_guard BEFORE INSERT OR UPDATE ON public.hotte_catalogue FOR EACH ROW EXECUTE FUNCTION private.hotte_catalogue_guard();
CREATE FUNCTION private.hotte_catalogue_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'ADMIN requis' USING ERRCODE='42501'; END IF;
 INSERT INTO public.hotte_offer_history(offer_id,action,reason,actor)
 VALUES(NEW.offer_id,CASE WHEN NEW.visible THEN 'catalogue_publication' ELSE 'catalogue_retrait' END,
 CASE WHEN NEW.visible THEN 'Fiche publique autorisée' ELSE 'Fiche masquée; exemplaires privés conservés' END,auth.uid());
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.hotte_catalogue_record() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER hotte_catalogue_record AFTER INSERT OR UPDATE ON public.hotte_catalogue FOR EACH ROW EXECUTE FUNCTION private.hotte_catalogue_record();
COMMIT;
