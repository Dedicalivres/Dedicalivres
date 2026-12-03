-- HOTTE-VISUELS-02: isolated candidate, apply only after disposable PostgreSQL recipe.
BEGIN;
CREATE OR REPLACE FUNCTION private.hotte_offer_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE visual_only boolean; object_name text;
BEGIN
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'ADMIN requis' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' THEN
   visual_only := OLD.status IN ('valide','a_revoir','complement')
     AND NEW.cover_url IS DISTINCT FROM OLD.cover_url AND NEW.visual_ok
     AND (to_jsonb(NEW)-'cover_url'-'visual_ok')=(to_jsonb(OLD)-'cover_url'-'visual_ok')
     AND NEW.cover_url ~ ('^https://pwyetrqyiaxpzjrafpvb[.]supabase[.]co/storage/v1/object/public/event-images/hotte-replacements/'||OLD.id::text||'/[0-9a-f-]{36}[.]jpg$');
   IF visual_only THEN
     IF auth.uid() IS NULL THEN RAISE EXCEPTION 'ADMIN requis' USING ERRCODE='42501'; END IF;
     object_name:=split_part(NEW.cover_url,'/event-images/',2);
     IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='event-images' AND name=object_name AND metadata->>'mimetype'='image/jpeg') THEN
       RAISE EXCEPTION 'Fichier de couverture absent' USING ERRCODE='23514';
     END IF;
     NEW.revision:=OLD.revision+1;
     RETURN NEW;
   END IF;
   IF OLD.status IN ('valide','refuse') THEN RAISE EXCEPTION 'Proposition déjà tranchée' USING ERRCODE='23514'; END IF;
   IF NEW.status='a_revoir' AND OLD.status<>'a_revoir' THEN RAISE EXCEPTION 'Décision non autorisée' USING ERRCODE='23514'; END IF;
   NEW.revision:=OLD.revision+1;
   IF NEW.status<>'a_revoir' THEN NEW.reviewed_at:=now(); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION private.hotte_offer_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'ADMIN requis' USING ERRCODE='42501'; END IF;
 IF TG_OP='INSERT' THEN
  INSERT INTO public.hotte_offer_history(offer_id,action,reason,actor) VALUES(NEW.id,'reception','Saisie structurée',auth.uid());
 ELSE
  IF OLD.status IN ('valide','a_revoir','complement') AND NEW.cover_url IS DISTINCT FROM OLD.cover_url AND NEW.visual_ok
    AND (to_jsonb(NEW)-'cover_url'-'visual_ok'-'revision')=(to_jsonb(OLD)-'cover_url'-'visual_ok'-'revision')
    AND NEW.cover_url ~ ('^https://pwyetrqyiaxpzjrafpvb[.]supabase[.]co/storage/v1/object/public/event-images/hotte-replacements/'||OLD.id::text||'/[0-9a-f-]{36}[.]jpg$') THEN
   INSERT INTO public.hotte_offer_history(offer_id,action,reason,actor) VALUES(NEW.id,'cover_replacement','Visuel remplacé; ancienne URL : '||OLD.cover_url,auth.uid());
   IF NEW.status='valide' THEN
    UPDATE public.hotte_catalogue SET include_cover=include_cover WHERE offer_id=NEW.id AND include_cover;
   END IF;
   RETURN NEW;
  END IF;
  INSERT INTO public.hotte_offer_history(offer_id,action,reason,actor) VALUES(NEW.id,NEW.status,NEW.reason,auth.uid());
  IF NEW.status='valide' THEN
   INSERT INTO public.hotte_gift_units(offer_id,unit) SELECT NEW.id,g FROM generate_series(1,NEW.quantity) g ORDER BY g;
  END IF;
 END IF;
 RETURN NEW;
END $$;
COMMIT;
