-- Phase 1: append-only storage for AI-added learning entries.
-- This migration is additive: it does not alter chat tables or their RLS policies.
-- Apply only after reviewing the existing Supabase policies and project configuration.

create table if not exists public.learning_entry_additions (
  id uuid primary key default gen_random_uuid(),
  domain text not null,
  level text not null,
  lesson integer not null,
  entry_id text not null,
  normalized_key text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  created_by text not null default 'mcp',
  source text not null default 'mcp',
  schema_version integer not null default 1,

  constraint learning_entry_additions_domain_check
    check (domain in ('grammar', 'kanji', 'vocabulary', 'adverb')),

  -- Restrict to level/domain combinations that currently have lesson JSON assets.
  -- Lesson-file existence is additionally checked by the MCP server against the live catalog.
  constraint learning_entry_additions_domain_level_check
    check (
      (domain = 'grammar' and level in ('N2', 'N3'))
      or (domain = 'kanji' and level in ('N2', 'N3', 'N4'))
      or (domain = 'vocabulary' and level in ('N2', 'N3', 'N4', 'N5', 'N6'))
      or (domain = 'adverb' and level = 'N3')
    ),

  constraint learning_entry_additions_lesson_check
    check (lesson > 0),

  constraint learning_entry_additions_entry_id_check
    check (length(btrim(entry_id)) > 0),

  constraint learning_entry_additions_normalized_key_check
    check (length(btrim(normalized_key)) > 0),

  constraint learning_entry_additions_payload_object_check
    check (jsonb_typeof(payload) = 'object'),

  constraint learning_entry_additions_schema_version_check
    check (schema_version > 0),

  constraint learning_entry_additions_location_entry_unique
    unique (domain, level, lesson, entry_id),

  constraint learning_entry_additions_location_key_unique
    unique (domain, level, lesson, normalized_key)
);

create index if not exists learning_entry_additions_lesson_created_idx
  on public.learning_entry_additions (domain, level, lesson, created_at, id);

alter table public.learning_entry_additions enable row level security;

-- Browser clients may read learning additions. No browser write policy is created.
drop policy if exists learning_entry_additions_public_read
  on public.learning_entry_additions;

create policy learning_entry_additions_public_read
  on public.learning_entry_additions
  for select
  to anon, authenticated
  using (true);

revoke all on table public.learning_entry_additions from anon, authenticated;
grant select on table public.learning_entry_additions to anon, authenticated;
grant all on table public.learning_entry_additions to service_role;

-- Enforce append-only behavior even for privileged server credentials.
create or replace function public.prevent_learning_entry_additions_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'learning_entry_additions is append-only; % is not allowed', tg_op
    using errcode = '55000';
end;
$$;

drop trigger if exists learning_entry_additions_append_only
  on public.learning_entry_additions;

create trigger learning_entry_additions_append_only
  before update or delete on public.learning_entry_additions
  for each row execute function public.prevent_learning_entry_additions_mutation();

-- Add the table to Supabase Realtime when the standard publication exists.
-- Safe to re-run: skips the table if it is already included.
do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'learning_entry_additions'
  ) then
    execute 'alter publication supabase_realtime add table public.learning_entry_additions';
  end if;
end;
$$;

comment on table public.learning_entry_additions is
  'Append-only JSONB overlay for AI-added Japanese learning entries; baseline entries remain in version-controlled JSON assets.';
