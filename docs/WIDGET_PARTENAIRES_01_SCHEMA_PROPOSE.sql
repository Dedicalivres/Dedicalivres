BEGIN;
CREATE TABLE public.partner_widget_settings (
 id integer PRIMARY KEY CHECK(id=1), enabled boolean NOT NULL DEFAULT false, revision integer NOT NULL DEFAULT 1
);
INSERT INTO public.partner_widget_settings(id,enabled) VALUES(1,false);
CREATE TABLE public.partner_widgets (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 1 AND 100),
 author text NOT NULL CHECK(char_length(btrim(author)) BETWEEN 1 AND 100),
 description text NOT NULL CHECK(char_length(btrim(description)) BETWEEN 1 AND 450),
 kind text NOT NULL CHECK(kind IN ('ulule','card','banner')),
 campaign_url text NOT NULL CHECK(char_length(campaign_url)<=500 AND campaign_url ~ '^https://[a-zA-Z0-9.-]+(/[^[:space:]<>]*|$)' AND campaign_url !~ '[@?#%]' AND position(chr(92) in campaign_url)=0 AND campaign_url !~ '[[:space:]<>]'),
 embed_url text NOT NULL DEFAULT '' CHECK(embed_url='' OR (char_length(embed_url)<=500 AND embed_url ~ '^https://((fr|www|en|es|de|it)[.])?ulule[.]com/([a-zA-Z0-9_-]+/)*widget(/[a-zA-Z0-9_-]+)*/?$')),
 image_url text NOT NULL DEFAULT '' CHECK(image_url='' OR (char_length(image_url)<=500 AND image_url ~ '^https://(dedicalivres[.]fr|pub-45a59368068e48578d3b1a1bb519c543[.]r2[.]dev)/[a-zA-Z0-9_./%-]+$' AND image_url !~ '[.][.]' AND image_url !~* '%(2e|2f|5c)')),
 voluntary boolean NOT NULL DEFAULT true,
 enabled boolean NOT NULL DEFAULT false,
 featured boolean NOT NULL DEFAULT false,
 home_list boolean NOT NULL DEFAULT true,
 priority integer NOT NULL DEFAULT 0 CHECK(priority BETWEEN 0 AND 100),
 starts_on date NOT NULL, ends_on date NOT NULL CHECK(ends_on>=starts_on),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>=1),
 CHECK(NOT enabled OR voluntary),
 CHECK(kind='ulule' OR embed_url=''),
 CHECK(kind<>'ulule' OR campaign_url ~ '^https://((fr|www|en|es|de|it)[.])?ulule[.]com/[a-zA-Z0-9_-]+/?$')
);
ALTER TABLE public.partner_widget_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_widgets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_widget_settings, public.partner_widgets FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.partner_widget_settings,public.partner_widgets TO anon,authenticated;
GRANT UPDATE(enabled) ON public.partner_widget_settings TO authenticated;
GRANT INSERT(title,author,description,kind,campaign_url,embed_url,image_url,voluntary,enabled,featured,home_list,priority,starts_on,ends_on) ON public.partner_widgets TO authenticated;
GRANT UPDATE(title,author,description,kind,campaign_url,embed_url,image_url,voluntary,enabled,featured,home_list,priority,starts_on,ends_on) ON public.partner_widgets TO authenticated;
CREATE POLICY partner_settings_read ON public.partner_widget_settings FOR SELECT TO anon,authenticated USING(true);
CREATE POLICY partner_settings_admin ON public.partner_widget_settings FOR UPDATE TO authenticated USING((SELECT private.is_admin())) WITH CHECK((SELECT private.is_admin()));
CREATE POLICY partner_public_read ON public.partner_widgets FOR SELECT TO anon,authenticated USING(enabled AND (now() AT TIME ZONE 'Europe/Paris')::date BETWEEN starts_on AND ends_on AND EXISTS (SELECT 1 FROM public.partner_widget_settings WHERE id=1 AND enabled));
CREATE POLICY partner_admin_read ON public.partner_widgets FOR SELECT TO authenticated USING((SELECT private.is_admin()));
CREATE POLICY partner_admin_insert ON public.partner_widgets FOR INSERT TO authenticated WITH CHECK((SELECT private.is_admin()));
CREATE POLICY partner_admin_update ON public.partner_widgets FOR UPDATE TO authenticated USING((SELECT private.is_admin())) WITH CHECK((SELECT private.is_admin()));
CREATE FUNCTION private.partner_widget_revision() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NOT private.is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'ADMIN requis' USING ERRCODE='42501'; END IF;
 NEW.revision:=OLD.revision+1; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.partner_widget_revision() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER partner_settings_revision BEFORE UPDATE ON public.partner_widget_settings FOR EACH ROW EXECUTE FUNCTION private.partner_widget_revision();
CREATE TRIGGER partner_campaign_revision BEFORE UPDATE ON public.partner_widgets FOR EACH ROW EXECUTE FUNCTION private.partner_widget_revision();
COMMIT;
