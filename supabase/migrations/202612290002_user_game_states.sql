create table if not exists public.user_game_states (
  user_id uuid primary key references auth.users (id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.user_game_states enable row level security;

drop policy if exists "user_game_states_select_own" on public.user_game_states;
create policy "user_game_states_select_own"
on public.user_game_states
for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "user_game_states_insert_own" on public.user_game_states;
create policy "user_game_states_insert_own"
on public.user_game_states
for insert
to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "user_game_states_update_own" on public.user_game_states;
create policy "user_game_states_update_own"
on public.user_game_states
for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

grant select, insert, update on public.user_game_states to authenticated;
