-- Kanji Sprint 15-day progress, attempts, and adaptive review state.
-- Anonymous Supabase users have the Postgres role "authenticated"; ownership is
-- enforced with auth.uid() rather than a client-provided device identifier.

create table if not exists public.kanji_sprint_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_version text not null default 'n2-15-day-v1',
  started_at timestamptz not null default now(),
  current_day smallint not null default 1 check (current_day between 1 and 15),
  completed_days smallint[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.kanji_sprint_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  day_number smallint not null check (day_number between 1 and 15),
  question_number smallint not null check (question_number between 1 and 40),
  kanji text not null check (length(btrim(kanji)) > 0),
  selected_answer text not null,
  correct_answer text not null,
  is_correct boolean not null,
  attempted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.kanji_sprint_review_stats (
  user_id uuid not null references auth.users(id) on delete cascade,
  kanji text not null check (length(btrim(kanji)) > 0),
  wrong_count integer not null default 0 check (wrong_count >= 0),
  correct_streak integer not null default 0 check (correct_streak >= 0),
  review_priority numeric not null default 1,
  next_review_day smallint not null default 1 check (next_review_day between 1 and 15),
  last_answered_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, kanji)
);

create index if not exists kanji_sprint_attempts_user_day_idx
  on public.kanji_sprint_attempts (user_id, day_number, attempted_at desc);
create index if not exists kanji_sprint_review_due_idx
  on public.kanji_sprint_review_stats (user_id, next_review_day, review_priority desc);

alter table public.kanji_sprint_progress enable row level security;
alter table public.kanji_sprint_attempts enable row level security;
alter table public.kanji_sprint_review_stats enable row level security;

grant select, insert, update, delete on public.kanji_sprint_progress to authenticated;
grant select, insert, update, delete on public.kanji_sprint_attempts to authenticated;
grant select, insert, update, delete on public.kanji_sprint_review_stats to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_progress' and policyname='kanji_sprint_progress_select_own') then
    create policy kanji_sprint_progress_select_own on public.kanji_sprint_progress for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_progress' and policyname='kanji_sprint_progress_insert_own') then
    create policy kanji_sprint_progress_insert_own on public.kanji_sprint_progress for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_progress' and policyname='kanji_sprint_progress_update_own') then
    create policy kanji_sprint_progress_update_own on public.kanji_sprint_progress for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_progress' and policyname='kanji_sprint_progress_delete_own') then
    create policy kanji_sprint_progress_delete_own on public.kanji_sprint_progress for delete to authenticated using ((select auth.uid()) = user_id);
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_attempts' and policyname='kanji_sprint_attempts_select_own') then
    create policy kanji_sprint_attempts_select_own on public.kanji_sprint_attempts for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_attempts' and policyname='kanji_sprint_attempts_insert_own') then
    create policy kanji_sprint_attempts_insert_own on public.kanji_sprint_attempts for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_attempts' and policyname='kanji_sprint_attempts_update_own') then
    create policy kanji_sprint_attempts_update_own on public.kanji_sprint_attempts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_attempts' and policyname='kanji_sprint_attempts_delete_own') then
    create policy kanji_sprint_attempts_delete_own on public.kanji_sprint_attempts for delete to authenticated using ((select auth.uid()) = user_id);
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_review_stats' and policyname='kanji_sprint_review_select_own') then
    create policy kanji_sprint_review_select_own on public.kanji_sprint_review_stats for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_review_stats' and policyname='kanji_sprint_review_insert_own') then
    create policy kanji_sprint_review_insert_own on public.kanji_sprint_review_stats for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_review_stats' and policyname='kanji_sprint_review_update_own') then
    create policy kanji_sprint_review_update_own on public.kanji_sprint_review_stats for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kanji_sprint_review_stats' and policyname='kanji_sprint_review_delete_own') then
    create policy kanji_sprint_review_delete_own on public.kanji_sprint_review_stats for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end $$;
