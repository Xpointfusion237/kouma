-- KOUMA — Messagerie privée (conversations 1:1 et groupes)
-- À exécuter une seule fois dans Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  title text,
  is_group boolean not null default false,
  created_at timestamptz not null default now(),
  constraint conversations_title_length check (title is null or char_length(title) between 1 and 80)
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  read_at timestamptz,
  constraint messages_body_length check (char_length(btrim(body)) between 1 and 4000)
);

-- Compléter les tables créées avant cette migration, sans effacer les données.
alter table public.conversations add column if not exists title text;
alter table public.conversations add column if not exists is_group boolean not null default false;
alter table public.conversations add column if not exists created_at timestamptz not null default now();

alter table public.conversation_members add column if not exists joined_at timestamptz not null default now();
alter table public.conversation_members add column if not exists last_read_at timestamptz;

alter table public.messages add column if not exists created_at timestamptz not null default now();
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists read_at timestamptz;

create index if not exists conversation_members_user_idx on public.conversation_members(user_id, joined_at desc);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at desc);
create index if not exists messages_unread_idx on public.messages(conversation_id, read_at) where read_at is null;

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

-- Fonction privée utilisée uniquement par les politiques RLS pour éviter une récursion
-- de conversation_members lors de la vérification d'appartenance.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
create or replace function private.is_kouma_conversation_member(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = (select auth.uid())
  );
$$;
revoke all on function private.is_kouma_conversation_member(uuid) from public;
grant execute on function private.is_kouma_conversation_member(uuid) to authenticated;

drop policy if exists "Members can read their conversations" on public.conversations;
create policy "Members can read their conversations" on public.conversations
for select to authenticated
using (created_by = (select auth.uid()) or private.is_kouma_conversation_member(id));

drop policy if exists "Users create conversations" on public.conversations;
create policy "Users create conversations" on public.conversations
for insert to authenticated
with check (created_by = (select auth.uid()));

drop policy if exists "Members can read conversation participants" on public.conversation_members;
create policy "Members can read conversation participants" on public.conversation_members
for select to authenticated
using (private.is_kouma_conversation_member(conversation_id));

create or replace function private.is_kouma_conversation_creator(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id and c.created_by = (select auth.uid())
  );
$$;
revoke all on function private.is_kouma_conversation_creator(uuid) from public;
grant execute on function private.is_kouma_conversation_creator(uuid) to authenticated;

drop policy if exists "Conversation creator adds participants" on public.conversation_members;
create policy "Conversation creator adds participants" on public.conversation_members
for insert to authenticated
with check (private.is_kouma_conversation_creator(conversation_id));

drop policy if exists "Members update their read marker" on public.conversation_members;
create policy "Members update their read marker" on public.conversation_members
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "Members read messages" on public.messages;
create policy "Members read messages" on public.messages
for select to authenticated
using (private.is_kouma_conversation_member(conversation_id));

drop policy if exists "Members send as themselves" on public.messages;
create policy "Members send as themselves" on public.messages
for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and private.is_kouma_conversation_member(conversation_id)
);

drop policy if exists "Members mark received messages read" on public.messages;

create or replace function public.mark_kouma_messages_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''

as $$
begin
  if not private.is_kouma_conversation_member(p_conversation_id) then
    raise exception 'Conversation inaccessible';
  end if;
  update public.messages
  set read_at = now()
  where conversation_id = p_conversation_id
    and sender_id <> (select auth.uid())
    and read_at is null;
end;
$$;
revoke all on function public.mark_kouma_messages_read(uuid) from public;
grant execute on function public.mark_kouma_messages_read(uuid) to authenticated;

grant select, insert on public.conversations to authenticated;
-- Empêcher la modification des identifiants de participation.
-- L'application n'a besoin de modifier que le marqueur last_read_at.
revoke update on public.conversation_members from authenticated;
grant update (last_read_at) on public.conversation_members to authenticated;

grant select, insert on public.conversation_members to authenticated;
grant select, insert on public.messages to authenticated;

-- Activer les événements temps réel sans ajouter deux fois les mêmes tables.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_members') then
    alter publication supabase_realtime add table public.conversation_members;
  end if;
end $$;
