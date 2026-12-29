create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.campaigns (
  id text primary key check (id in ('tecnico', 'analista')),
  name text not null,
  level_label text not null,
  edital_reference text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.campaigns (id, name, level_label)
values
  ('tecnico', 'Técnico Legislativo', 'Nível médio'),
  ('analista', 'Analista Legislativo – TI', 'Nível superior')
on conflict (id) do nothing;

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  campaign_id text not null references public.campaigns (id) on delete cascade,
  name text not null,
  edital_topic text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (campaign_id, name)
);

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  name text not null,
  edital_reference text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (subject_id, name)
);

create table if not exists public.question_sources (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('official', 'authorial', 'project')),
  title text not null,
  institution text,
  exam_year integer,
  reference_url text,
  bibliographic_reference text,
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  campaign_id text not null references public.campaigns (id) on delete cascade,
  topic_id uuid references public.topics (id) on delete set null,
  source_id uuid references public.question_sources (id) on delete set null,
  owner_id uuid references auth.users (id) on delete cascade,
  prompt text not null,
  difficulty text not null default 'normal'
    check (difficulty in ('facil', 'normal', 'dificil', 'especialista')),
  origin text not null check (origin in ('official', 'authorial', 'project')),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  explanation text not null,
  answer_index integer not null check (answer_index between 0 and 4),
  duplicate_fingerprint text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (origin <> 'official')
    or source_id is not null
  )
);

create index if not exists questions_campaign_status_idx
  on public.questions (campaign_id, status);

create index if not exists questions_topic_idx
  on public.questions (topic_id);

create index if not exists questions_owner_idx
  on public.questions (owner_id);

create index if not exists questions_duplicate_idx
  on public.questions (duplicate_fingerprint)
  where duplicate_fingerprint is not null;

create table if not exists public.alternatives (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  position integer not null check (position between 0 and 4),
  content text not null,
  explanation text,
  created_at timestamptz not null default now(),
  unique (question_id, position)
);

create table if not exists public.question_reviews (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  reviewer_id uuid references auth.users (id) on delete set null,
  status text not null check (status in ('approved', 'rejected', 'needs_review')),
  comment text,
  created_at timestamptz not null default now()
);

create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  selected_index integer check (selected_index between 0 and 4),
  is_correct boolean not null,
  mode text not null,
  xp_awarded integer not null default 0 check (xp_awarded >= 0),
  answered_at timestamptz not null default now()
);

create index if not exists attempts_user_answered_idx
  on public.attempts (user_id, answered_at desc);

create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  campaign_id text not null references public.campaigns (id) on delete cascade,
  title text not null,
  mode text not null,
  correct_count integer not null default 0 check (correct_count >= 0),
  total_count integer not null default 0 check (total_count >= correct_count),
  is_simulation boolean not null default false,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists study_sessions_user_completed_idx
  on public.study_sessions (user_id, completed_at desc);

create table if not exists public.achievements (
  id text primary key,
  title text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.user_achievements (
  user_id uuid not null references auth.users (id) on delete cascade,
  achievement_id text not null references public.achievements (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  campaign_id text references public.campaigns (id) on delete cascade,
  title text not null,
  description text not null default '',
  target_count integer not null default 1 check (target_count > 0),
  starts_at date not null default current_date,
  ends_at date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);

create table if not exists public.user_missions (
  user_id uuid not null references auth.users (id) on delete cascade,
  mission_id uuid not null references public.missions (id) on delete cascade,
  progress_count integer not null default 0 check (progress_count >= 0),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, mission_id)
);

create table if not exists public.review_schedule (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  due_at date not null,
  interval_days integer not null default 1 check (interval_days > 0),
  miss_count integer not null default 1 check (miss_count >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, question_id)
);

create index if not exists review_schedule_due_idx
  on public.review_schedule (user_id, due_at)
  where completed_at is null;

create table if not exists public.study_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  campaign_id text references public.campaigns (id) on delete set null,
  title text not null,
  body text not null,
  source_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.simulations (
  id uuid primary key default gen_random_uuid(),
  campaign_id text not null references public.campaigns (id) on delete cascade,
  title text not null,
  configuration jsonb not null default '{}'::jsonb,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.simulation_results (
  id uuid primary key default gen_random_uuid(),
  simulation_id uuid not null references public.simulations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  correct_count integer not null default 0 check (correct_count >= 0),
  total_count integer not null default 0 check (total_count >= correct_count),
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  completed_at timestamptz not null default now()
);

create index if not exists simulation_results_user_idx
  on public.simulation_results (user_id, completed_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists questions_set_updated_at on public.questions;
create trigger questions_set_updated_at
before update on public.questions
for each row execute function public.set_updated_at();

drop trigger if exists study_notes_set_updated_at on public.study_notes;
create trigger study_notes_set_updated_at
before update on public.study_notes
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.campaigns enable row level security;
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.question_sources enable row level security;
alter table public.questions enable row level security;
alter table public.alternatives enable row level security;
alter table public.question_reviews enable row level security;
alter table public.attempts enable row level security;
alter table public.study_sessions enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.missions enable row level security;
alter table public.user_missions enable row level security;
alter table public.review_schedule enable row level security;
alter table public.study_notes enable row level security;
alter table public.simulations enable row level security;
alter table public.simulation_results enable row level security;

create policy "profiles_select_own"
on public.profiles for select
to authenticated
using ((select auth.uid()) = id);

create policy "profiles_insert_own"
on public.profiles for insert
to authenticated
with check ((select auth.uid()) = id);

create policy "profiles_update_own"
on public.profiles for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

create policy "campaigns_read_authenticated"
on public.campaigns for select
to authenticated
using (active = true);

create policy "subjects_read_authenticated"
on public.subjects for select
to authenticated
using (true);

create policy "topics_read_authenticated"
on public.topics for select
to authenticated
using (true);

create policy "question_sources_read_authenticated"
on public.question_sources for select
to authenticated
using (true);

create policy "questions_read_approved_or_owned"
on public.questions for select
to authenticated
using (status = 'approved' or owner_id = (select auth.uid()));

create policy "questions_insert_own"
on public.questions for insert
to authenticated
with check (owner_id = (select auth.uid()));

create policy "questions_update_own_pending"
on public.questions for update
to authenticated
using (owner_id = (select auth.uid()) and status = 'pending')
with check (owner_id = (select auth.uid()) and status = 'pending');

create policy "questions_delete_own_pending"
on public.questions for delete
to authenticated
using (owner_id = (select auth.uid()) and status = 'pending');

create policy "alternatives_read_visible_questions"
on public.alternatives for select
to authenticated
using (
  exists (
    select 1
    from public.questions q
    where q.id = alternatives.question_id
      and (q.status = 'approved' or q.owner_id = (select auth.uid()))
  )
);

create policy "alternatives_insert_owned_pending_questions"
on public.alternatives for insert
to authenticated
with check (
  exists (
    select 1
    from public.questions q
    where q.id = alternatives.question_id
      and q.owner_id = (select auth.uid())
      and q.status = 'pending'
  )
);

create policy "alternatives_update_owned_pending_questions"
on public.alternatives for update
to authenticated
using (
  exists (
    select 1
    from public.questions q
    where q.id = alternatives.question_id
      and q.owner_id = (select auth.uid())
      and q.status = 'pending'
  )
)
with check (
  exists (
    select 1
    from public.questions q
    where q.id = alternatives.question_id
      and q.owner_id = (select auth.uid())
      and q.status = 'pending'
  )
);

create policy "alternatives_delete_owned_pending_questions"
on public.alternatives for delete
to authenticated
using (
  exists (
    select 1
    from public.questions q
    where q.id = alternatives.question_id
      and q.owner_id = (select auth.uid())
      and q.status = 'pending'
  )
);

create policy "question_reviews_read_own"
on public.question_reviews for select
to authenticated
using (
  reviewer_id = (select auth.uid())
  or exists (
    select 1
    from public.questions q
    where q.id = question_reviews.question_id
      and q.owner_id = (select auth.uid())
  )
);

create policy "question_reviews_insert_own"
on public.question_reviews for insert
to authenticated
with check (reviewer_id = (select auth.uid()));

create policy "attempts_select_own"
on public.attempts for select
to authenticated
using (user_id = (select auth.uid()));

create policy "attempts_insert_own"
on public.attempts for insert
to authenticated
with check (user_id = (select auth.uid()));

create policy "study_sessions_select_own"
on public.study_sessions for select
to authenticated
using (user_id = (select auth.uid()));

create policy "study_sessions_insert_own"
on public.study_sessions for insert
to authenticated
with check (user_id = (select auth.uid()));

create policy "study_sessions_update_own"
on public.study_sessions for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "achievements_read_authenticated"
on public.achievements for select
to authenticated
using (true);

create policy "user_achievements_select_own"
on public.user_achievements for select
to authenticated
using (user_id = (select auth.uid()));

create policy "user_achievements_insert_own"
on public.user_achievements for insert
to authenticated
with check (user_id = (select auth.uid()));

create policy "missions_read_active"
on public.missions for select
to authenticated
using (active = true);

create policy "user_missions_select_own"
on public.user_missions for select
to authenticated
using (user_id = (select auth.uid()));

create policy "user_missions_insert_own"
on public.user_missions for insert
to authenticated
with check (user_id = (select auth.uid()));

create policy "user_missions_update_own"
on public.user_missions for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "review_schedule_select_own"
on public.review_schedule for select
to authenticated
using (user_id = (select auth.uid()));

create policy "review_schedule_insert_own"
on public.review_schedule for insert
to authenticated
with check (user_id = (select auth.uid()));

create policy "review_schedule_update_own"
on public.review_schedule for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "study_notes_select_own"
on public.study_notes for select
to authenticated
using (user_id = (select auth.uid()));

create policy "study_notes_insert_own"
on public.study_notes for insert
to authenticated
with check (user_id = (select auth.uid()));

create policy "study_notes_update_own"
on public.study_notes for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "study_notes_delete_own"
on public.study_notes for delete
to authenticated
using (user_id = (select auth.uid()));

create policy "simulations_read_authenticated"
on public.simulations for select
to authenticated
using (is_active = true);

create policy "simulation_results_select_own"
on public.simulation_results for select
to authenticated
using (user_id = (select auth.uid()));

create policy "simulation_results_insert_own"
on public.simulation_results for insert
to authenticated
with check (user_id = (select auth.uid()));

grant usage on schema public to authenticated;
grant select on public.campaigns, public.subjects, public.topics, public.question_sources, public.achievements, public.missions, public.simulations to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.questions to authenticated;
grant select, insert, update, delete on public.alternatives to authenticated;
grant select, insert on public.question_reviews to authenticated;
grant select, insert on public.attempts to authenticated;
grant select, insert, update on public.study_sessions to authenticated;
grant select, insert on public.user_achievements to authenticated;
grant select, insert, update on public.user_missions to authenticated;
grant select, insert, update on public.review_schedule to authenticated;
grant select, insert, update, delete on public.study_notes to authenticated;
grant select, insert on public.simulation_results to authenticated;
