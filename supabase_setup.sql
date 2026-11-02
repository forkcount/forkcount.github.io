-- =============================================================================
-- ForkCount Non-Destructive Supabase Schema, Grants & RLS Setup Script
-- Run in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/pyiljwilbxgkrkynmejg/sql/new
--
-- RULES ENFORCED:
-- - Does NOT drop or recreate any existing tables.
-- - Does NOT delete any data or existing accounts.
-- - Uses CREATE TABLE IF NOT EXISTS + ALTER TABLE ADD COLUMN IF NOT EXISTS.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Schema-level privileges
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 2. public.profiles (matches exact 20-column schema)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  email text,
  name text,
  gender text,
  age integer,
  height_cm numeric,
  current_weight_kg numeric,
  goal_weight_kg numeric,
  body_fat_percent numeric,
  fitness_level text,
  activity_level text,
  goal text,
  target_calories integer,
  country text,
  diet text DEFAULT 'none',
  exclusions text[] DEFAULT '{}',
  is_dev boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  last_login timestamptz
);

-- Ensure any missing columns exist without dropping or recreating public.profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS age integer;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS height_cm numeric;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS current_weight_kg numeric;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS goal_weight_kg numeric;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS body_fat_percent numeric;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS fitness_level text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS activity_level text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS goal text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS target_calories integer;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS country text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS diet text DEFAULT 'none';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS exclusions text[] DEFAULT '{}';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_dev boolean DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_login timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS current_streak integer DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS longest_streak integer DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_logged_date date;

-- Grant required table-level privileges (fixes 42501 permission denied for table profiles)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated, service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own profile read" ON public.profiles;
CREATE POLICY "own profile read" ON public.profiles
  FOR SELECT TO authenticated USING ((select auth.uid()) = id);

DROP POLICY IF EXISTS "own profile insert" ON public.profiles;
CREATE POLICY "own profile insert" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "own profile update" ON public.profiles;
CREATE POLICY "own profile update" ON public.profiles
  FOR UPDATE TO authenticated USING ((select auth.uid()) = id);

DROP POLICY IF EXISTS "own profile delete" ON public.profiles;
CREATE POLICY "own profile delete" ON public.profiles
  FOR DELETE TO authenticated USING ((select auth.uid()) = id);

-- Automatically insert a profile row on auth.users signup (works even when email confirmation is enabled)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username text;
BEGIN
  v_username := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data->>'username'), ''),
    split_part(COALESCE(NEW.email, NEW.id::text), '@', 1)
  );

  INSERT INTO public.profiles (
    id, username, email, name, diet, exclusions, is_dev, created_at, last_login
  )
  VALUES (
    NEW.id,
    lower(v_username),
    NEW.email,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'name'), ''), v_username),
    'none',
    '{}',
    COALESCE((NEW.raw_user_meta_data->>'isDev')::boolean, false),
    now(),
    now()
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Remaining 6 Required Application Tables in public schema
CREATE TABLE IF NOT EXISTS public.diary_entries (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  date text NOT NULL,
  items jsonb DEFAULT '[]'::jsonb,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_diary_entries_user_id ON public.diary_entries(user_id);

CREATE TABLE IF NOT EXISTS public.water_entries (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  date text NOT NULL,
  glasses integer DEFAULT 0,
  ml integer DEFAULT 0,
  target integer DEFAULT 8,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_water_entries_user_id ON public.water_entries(user_id);

CREATE TABLE IF NOT EXISTS public.exercise_entries (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  date text NOT NULL,
  items jsonb DEFAULT '[]'::jsonb,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_exercise_entries_user_id ON public.exercise_entries(user_id);

CREATE TABLE IF NOT EXISTS public.weight_entries (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  date text NOT NULL,
  weight_kg numeric NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_weight_entries_user_id ON public.weight_entries(user_id);

CREATE TABLE IF NOT EXISTS public.plans (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  plan jsonb NOT NULL,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_plans_user_id ON public.plans(user_id);

CREATE TABLE IF NOT EXISTS public.community_posts (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  author_username text,
  text text NOT NULL,
  image_url text,
  like_count integer DEFAULT 0,
  reply_count integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_community_posts_user_id ON public.community_posts(user_id);

-- 4. Table-level Grants & Row Level Security for the 6 tables
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.diary_entries,
  public.water_entries,
  public.exercise_entries,
  public.weight_entries,
  public.plans,
  public.community_posts
TO authenticated, service_role;

GRANT SELECT ON TABLE public.community_posts TO anon;

ALTER TABLE public.diary_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exercise_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weight_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'diary_entries',
    'water_entries',
    'exercise_entries',
    'weight_entries',
    'plans'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "own %s read" ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "own %s read" ON public.%I FOR SELECT TO authenticated USING ((select auth.uid())::text = user_id)',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS "own %s insert" ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "own %s insert" ON public.%I FOR INSERT TO authenticated WITH CHECK ((select auth.uid())::text = user_id)',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS "own %s update" ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "own %s update" ON public.%I FOR UPDATE TO authenticated USING ((select auth.uid())::text = user_id)',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS "own %s delete" ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "own %s delete" ON public.%I FOR DELETE TO authenticated USING ((select auth.uid())::text = user_id)',
      tbl, tbl
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS "community_posts read" ON public.community_posts;
CREATE POLICY "community_posts read" ON public.community_posts
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "own community_posts insert" ON public.community_posts;
CREATE POLICY "own community_posts insert" ON public.community_posts
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid())::text = user_id);

DROP POLICY IF EXISTS "own community_posts update" ON public.community_posts;
CREATE POLICY "own community_posts update" ON public.community_posts
  FOR UPDATE TO authenticated USING ((select auth.uid())::text = user_id);

DROP POLICY IF EXISTS "own community_posts delete" ON public.community_posts;
CREATE POLICY "own community_posts delete" ON public.community_posts
  FOR DELETE TO authenticated USING ((select auth.uid())::text = user_id);

-- 5. Backfill profile rows for existing auth.users accounts if missing (never deletes or overwrites user data)
INSERT INTO public.profiles (
  id, username, email, name, gender, age, height_cm, current_weight_kg, goal_weight_kg,
  fitness_level, activity_level, goal, target_calories, diet, exclusions, is_dev
)
SELECT
  u.id,
  COALESCE(NULLIF(lower(btrim(u.raw_user_meta_data->>'username')), ''), split_part(u.email, '@', 1)),
  u.email,
  COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'name'), ''), split_part(u.email, '@', 1)),
  CASE WHEN u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com') THEN 'female' ELSE NULL END,
  CASE WHEN u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com') THEN 43 ELSE NULL END,
  CASE WHEN u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com') THEN 165 ELSE NULL END,
  CASE WHEN u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com') THEN 79.6 ELSE NULL END,
  CASE WHEN u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com') THEN 65 ELSE NULL END,
  CASE WHEN u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com') THEN 'intermediate' ELSE NULL END,
  CASE WHEN u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com') THEN 'moderate' ELSE NULL END,
  CASE WHEN u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com') THEN 'lose_normal' ELSE NULL END,
  CASE WHEN u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com') THEN 1750 ELSE NULL END,
  'none',
  '{}',
  COALESCE((u.raw_user_meta_data->>'isDev')::boolean, u.email IN ('forkcount.dev@forkcount.app', 'housefly@mail2world.com'))
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
