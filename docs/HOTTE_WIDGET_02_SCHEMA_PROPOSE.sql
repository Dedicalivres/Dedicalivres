-- HOTTE-WIDGET-02 : proposition de migration, NE PAS exécuter sans validation.
-- Aucun registre de concours ni donnée privée dans cette table.
BEGIN;
CREATE TABLE public.hotte_widget_settings (
 id smallint PRIMARY KEY CHECK (id = 1),
 enabled boolean NOT NULL DEFAULT false,
 title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 100 AND char_length(title) <= 100),
 description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 280 AND char_length(description) <= 280),
 starts_on date NOT NULL DEFAULT DATE '2026-12-01',
 ends_on date NOT NULL DEFAULT DATE '2026-12-26',
 initial_mode text NOT NULL DEFAULT 'expanded' CHECK (initial_mode IN ('expanded','compact')),
 revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
 CHECK (starts_on >= DATE '2026-12-01' AND ends_on >= starts_on)
);
ALTER TABLE public.hotte_widget_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hotte_widget_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.hotte_widget_settings TO anon, authenticated;
GRANT UPDATE (enabled,title,description,starts_on,ends_on,initial_mode,revision) ON public.hotte_widget_settings TO authenticated;
CREATE POLICY hotte_widget_public_read ON public.hotte_widget_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY hotte_widget_admin_update ON public.hotte_widget_settings FOR UPDATE TO authenticated
 USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
INSERT INTO public.hotte_widget_settings (id,enabled,title,description)
 VALUES (1,false,'La Hotte littéraire de Noël','Des auteurs partagent leurs histoires et offrent des livres aux lecteurs.');
COMMIT;
