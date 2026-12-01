-- HOTTE-FORMULAIRE-AUTEURS-01 : proposition à qualifier hors production.
-- Ne pas appliquer avant recette PostgreSQL/RLS et navigateur, contrôle anti-abus et GO.
begin;
create table public.hotte_author_intake (
  id uuid primary key,
  work_nonce integer not null check (work_nonce between 0 and 16777215),
  work_day date not null,
  author text not null check (author=btrim(author) and char_length(author) between 2 and 100 and position('@' in author)=0),
  email text not null check (email=lower(btrim(email)) and char_length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' and email !~ '[.]invalid$'),
  title text not null check (title=btrim(title) and char_length(title) between 3 and 120 and position('@' in title)=0),
  quantity integer not null check (quantity between 1 and 100),
  file_format text not null check (file_format in ('EPUB','PDF','EPUB et PDF','Autre format numérique')),
  territories text not null check (char_length(btrim(territories)) between 2 and 120),
  delivery_details text not null check (char_length(btrim(delivery_details)) between 2 and 160),
  protection text not null default '' check (char_length(protection)<=60),
  book_url text not null default '' check (char_length(book_url)<=1000 and (book_url='' or book_url ~ '^https://[^/@[:space:]]+(/[^[:space:]]*)?$')),
  cover_url text not null default '' check (char_length(cover_url)<=1000 and (cover_url='' or cover_url ~ '^https://[^/@[:space:]]+(/[^[:space:]]*)?$')),
  cover_jpeg text not null default '' check (char_length(cover_jpeg)<=400000 and (cover_jpeg='' or (left(cover_jpeg,4)='/9j/' and cover_jpeg ~ '^[A-Za-z0-9+/]+={0,2}$' and length(cover_jpeg)%4=0))),
  rights_confirmed boolean not null check (rights_confirmed),
  direct_free_confirmed boolean not null check (direct_free_confirmed),
  consent boolean not null check (consent),
  received_at timestamptz not null default now(),
  imported_at timestamptz,
  imported_offer_id bigint unique references public.hotte_author_offers(id),
  check (cover_url='' or cover_jpeg=''),
  check ((imported_at is null) = (imported_offer_id is null))
);
create index hotte_intake_received_idx on public.hotte_author_intake(received_at);
create index hotte_intake_email_received_idx on public.hotte_author_intake(email,received_at);
alter table public.hotte_author_intake enable row level security;
revoke all on public.hotte_author_intake from public, anon, authenticated;
grant insert (id,work_nonce,work_day,author,email,title,quantity,file_format,territories,delivery_details,protection,book_url,cover_url,cover_jpeg,rights_confirmed,direct_free_confirmed,consent) on public.hotte_author_intake to anon, authenticated;
grant select, delete on public.hotte_author_intake to authenticated;
grant update (imported_at,imported_offer_id,cover_jpeg) on public.hotte_author_intake to authenticated;
create policy hotte_intake_receive on public.hotte_author_intake for insert to anon,authenticated
with check (imported_at is null and imported_offer_id is null and (now() at time zone 'Europe/Paris')::date between date '2026-12-01' and date '2026-12-24');
create policy hotte_intake_admin_read on public.hotte_author_intake for select to authenticated using ((select private.is_admin()));
create policy hotte_intake_admin_update on public.hotte_author_intake for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy hotte_intake_admin_delete on public.hotte_author_intake for delete to authenticated using ((select private.is_admin()));
-- Preuve de travail datée, quotas et budget de stockage. Pas de preuve d’identité ni de CAPTCHA. Pas de lecture publique.
create function private.hotte_intake_quota() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.work_day <> (now() at time zone 'UTC')::date
    or pg_catalog.get_byte(pg_catalog.sha256(pg_catalog.convert_to(new.id::text || ':' || new.work_day::text || ':' || new.work_nonce::text,'UTF8')),0) <> 0
    or pg_catalog.get_byte(pg_catalog.sha256(pg_catalog.convert_to(new.id::text || ':' || new.work_day::text || ':' || new.work_nonce::text,'UTF8')),1) <> 0
    or pg_catalog.get_byte(pg_catalog.sha256(pg_catalog.convert_to(new.id::text || ':' || new.work_day::text || ':' || new.work_nonce::text,'UTF8')),2) >= 128 then
    raise exception 'Vérification de réception invalide' using errcode='23514';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(20261201, 81);
  if (select count(*) from public.hotte_author_intake where received_at > now()-interval '24 hours') >= 250
    or (select count(*) from public.hotte_author_intake where email=new.email and received_at > now()-interval '24 hours') >= 8
    or (select coalesce(sum(pg_catalog.octet_length(cover_jpeg)),0) from public.hotte_author_intake where imported_at is null) + pg_catalog.octet_length(new.cover_jpeg) > 16000000 then
    raise exception 'Réception temporairement limitée' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.hotte_intake_quota() from public,anon,authenticated;
create trigger hotte_intake_quota before insert on public.hotte_author_intake for each row execute function private.hotte_intake_quota();
-- Import transactionnel sous identité ADMIN réelle, déclencheurs existants préservés.
create function public.hotte_import_intake(p_id uuid,p_cover_url text) returns bigint
language plpgsql security invoker set search_path='' as $$
declare r public.hotte_author_intake%rowtype; target_id bigint; cover text;
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'ADMIN requis' using errcode='42501'; end if;
 select * into r from public.hotte_author_intake where id=p_id for update;
 if not found then raise exception 'Proposition introuvable'; end if;
 if r.imported_offer_id is not null then return r.imported_offer_id; end if;
 cover := coalesce(p_cover_url,'');
 if r.cover_jpeg<>'' then
   if cover !~ ('^https://[^/@[:space:]]+/storage/v1/object/public/event-images/hotte-intake/'||p_id::text||'[.]jpg$') then raise exception 'Couverture à vérifier'; end if;
 elsif cover <> r.cover_url then raise exception 'Couverture inattendue'; end if;
 insert into public.hotte_author_offers(ref,author,email,title,quantity,medium,state_text,cover_url,proposed_delivery)
 values ('WEB-'||r.id::text,r.author,r.email,r.title,r.quantity,'numerique',r.file_format,cover,
 'Territoires : '||r.territories||' ; remise : '||r.delivery_details||' ; protection : '||r.protection)
 returning id into target_id;
 update public.hotte_author_intake set imported_at=now(),imported_offer_id=target_id,cover_jpeg='' where id=p_id;
 return target_id;
end;
$$;
revoke all on function public.hotte_import_intake(uuid,text) from public,anon,authenticated;
grant execute on function public.hotte_import_intake(uuid,text) to authenticated;
commit;
