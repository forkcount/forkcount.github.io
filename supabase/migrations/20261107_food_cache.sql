create table if not exists public.food_cache (
  id uuid primary key default gen_random_uuid(),
  query text unique not null,
  result jsonb not null,
  created_at timestamptz default now()
);

alter table public.food_cache enable row level security;

create policy "anyone read cache" on public.food_cache for select using (true);
create policy "anyone write cache" on public.food_cache for insert with check (true);
create policy "anyone update cache" on public.food_cache for update using (true);

grant select, insert, update on public.food_cache to anon;
grant select, insert, update on public.food_cache to authenticated;
