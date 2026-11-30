-- HOTTE-CADEAUX-01. Proposed schema. No production execution without qualification.
BEGIN;
CREATE TABLE public.hotte_author_offers (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ref text NOT NULL UNIQUE CHECK(char_length(btrim(ref)) BETWEEN 1 AND 160),
 author text NOT NULL CHECK(char_length(btrim(author)) BETWEEN 2 AND 100 AND position('@' in author)=0),
 email text NOT NULL CHECK(char_length(email)<=254 AND email=lower(btrim(email)) AND email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' AND email !~ '[.]invalid$'),
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 3 AND 120 AND position('@' in title)=0),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 medium text NOT NULL CHECK(medium IN ('papier','numerique')),
 state_text text NOT NULL CHECK(char_length(btrim(state_text)) BETWEEN 1 AND 150 AND position('@' in state_text)=0),
 cover_url text NOT NULL DEFAULT '' CHECK(char_length(cover_url)<=1000 AND (cover_url='' OR cover_url ~ '^https://[^/@[:space:]]+(/[^[:space:]]*)?$')),
 proposed_delivery text NOT NULL DEFAULT '' CHECK(char_length(proposed_delivery)<=400),
 status text NOT NULL DEFAULT 'a_revoir' CHECK(status IN ('a_revoir','complement','refuse','valide')),
 reason text NOT NULL DEFAULT '' CHECK(char_length(reason)<=400),
 delivery text NOT NULL DEFAULT '' CHECK(delivery IN ('','papier_port_offert','papier_remise_gratuite','numerique_autorise')),
 rights_ok boolean NOT NULL DEFAULT false, visual_ok boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>=1),
 created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz,
 CHECK(status='a_revoir' OR char_length(btrim(reason))>=1),
 CHECK(status<>'valide' OR (
   ((medium='papier' AND delivery IN ('papier_port_offert','papier_remise_gratuite')) OR
    (medium='numerique' AND rights_ok AND delivery='numerique_autorise'))
    AND (cover_url='' OR visual_ok)
 ))
);
CREATE TABLE public.hotte_gift_units (
 position bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 offer_id bigint NOT NULL REFERENCES public.hotte_author_offers(id),
 unit integer NOT NULL CHECK(unit BETWEEN 1 AND 100),
 UNIQUE(offer_id,unit)
);
CREATE TABLE public.hotte_offer_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 offer_id bigint NOT NULL REFERENCES public.hotte_author_offers(id),
 action text NOT NULL,
 reason text NOT NULL,
 actor uuid NOT NULL,
 happened_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.hotte_author_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotte_gift_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotte_offer_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hotte_author_offers,public.hotte_gift_units,public.hotte_offer_history FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.hotte_author_offers,public.hotte_gift_units,public.hotte_offer_history TO authenticated;
GRANT INSERT(ref,author,email,title,quantity,medium,state_text,cover_url,proposed_delivery) ON public.hotte_author_offers TO authenticated;
GRANT UPDATE(author,email,title,quantity,medium,state_text,cover_url,proposed_delivery,status,reason,delivery,rights_ok,visual_ok) ON public.hotte_author_offers TO authenticated;
CREATE POLICY hotte_offers_read ON public.hotte_author_offers FOR SELECT TO authenticated USING ((SELECT private.is_admin()));
CREATE POLICY hotte_offers_insert ON public.hotte_author_offers FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY hotte_offers_update ON public.hotte_author_offers FOR UPDATE TO authenticated USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY hotte_units_read ON public.hotte_gift_units FOR SELECT TO authenticated USING ((SELECT private.is_admin()));
CREATE POLICY hotte_history_read ON public.hotte_offer_history FOR SELECT TO authenticated USING ((SELECT private.is_admin()));
CREATE FUNCTION private.hotte_offer_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'ADMIN requis' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' THEN
   IF OLD.status IN ('valide','refuse') THEN RAISE EXCEPTION 'Proposition déjà tranchée' USING ERRCODE='23514'; END IF;
   IF NEW.status='a_revoir' AND OLD.status<>'a_revoir' THEN RAISE EXCEPTION 'Décision non autorisée' USING ERRCODE='23514'; END IF;
   NEW.revision := OLD.revision+1;
   IF NEW.status<>'a_revoir' THEN NEW.reviewed_at:=now(); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION private.hotte_offer_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'ADMIN requis' USING ERRCODE='42501'; END IF;
 IF TG_OP='INSERT' THEN
  INSERT INTO public.hotte_offer_history(offer_id,action,reason,actor) VALUES(NEW.id,'reception','Saisie structurée',auth.uid());
 ELSE
  INSERT INTO public.hotte_offer_history(offer_id,action,reason,actor) VALUES(NEW.id,NEW.status,NEW.reason,auth.uid());
  IF NEW.status='valide' THEN
   INSERT INTO public.hotte_gift_units(offer_id,unit) SELECT NEW.id,g FROM generate_series(1,NEW.quantity) g ORDER BY g;
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.hotte_offer_guard(),private.hotte_offer_record() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER hotte_offer_guard BEFORE INSERT OR UPDATE ON public.hotte_author_offers FOR EACH ROW EXECUTE FUNCTION private.hotte_offer_guard();
CREATE TRIGGER hotte_offer_record AFTER INSERT OR UPDATE ON public.hotte_author_offers FOR EACH ROW EXECUTE FUNCTION private.hotte_offer_record();
COMMIT;
