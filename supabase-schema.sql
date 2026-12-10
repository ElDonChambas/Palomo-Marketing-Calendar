-- ============================================================================
-- PALOMO 1953 Marketing Calendar — Supabase Schema, Permissions & 2027 Pre-Seed Data
-- Idempotent script safe to re-run in the Supabase SQL Editor.
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Storage Bucket (marketing-previews)
INSERT INTO storage.buckets (id, name, public)
VALUES ('marketing-previews', 'marketing-previews', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 3. Tables & Constraints
CREATE TABLE IF NOT EXISTS public.calendar_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date date UNIQUE NOT NULL,
  title text,
  subtitle text,
  category text NOT NULL DEFAULT 'None' CHECK (
    category IN ('None', 'Holiday', 'Retail moment', 'Campaign ideas', 'Trade Show / Event')
  ),
  season text NOT NULL CHECK (season IN ('Winter', 'Spring', 'Summer', 'Fall')),
  is_season_start boolean NOT NULL DEFAULT false,
  is_key_event boolean NOT NULL DEFAULT false,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.meta_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day_date date NOT NULL REFERENCES public.calendar_days(date) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  cloud_folder_url text,
  caption text NOT NULL DEFAULT '',
  hashtags text NOT NULL DEFAULT '#palomo1953 #palomofootwear #TimelessStyle #MensFashion #MadeToLast #ThisIsLegacy',
  media_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  workflow_stage text NOT NULL DEFAULT 'not_started' CHECK (workflow_stage IN ('not_started', 'in_progress', 'pending_approval')),
  brand_manager_status text NOT NULL DEFAULT 'pending' CHECK (brand_manager_status IN ('pending', 'approved', 'rejected')),
  brand_owner_status text NOT NULL DEFAULT 'pending' CHECK (brand_owner_status IN ('pending', 'approved', 'rejected')),
  revision_notes text NOT NULL DEFAULT '',
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day_date date NOT NULL REFERENCES public.calendar_days(date) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  campaign_name text NOT NULL DEFAULT '',
  funnel_stage text NOT NULL DEFAULT 'TOF' CHECK (funnel_stage IN ('TOF', 'TOM', 'MOF', 'BOF')),
  main_caption text NOT NULL DEFAULT '',
  ad_notes text NOT NULL DEFAULT '',
  cloud_folder_url text,
  creatives jsonb NOT NULL DEFAULT '[]'::jsonb,
  workflow_stage text NOT NULL DEFAULT 'not_started' CHECK (workflow_stage IN ('not_started', 'in_progress', 'pending_approval')),
  brand_manager_status text NOT NULL DEFAULT 'pending' CHECK (brand_manager_status IN ('pending', 'approved', 'rejected')),
  brand_owner_status text NOT NULL DEFAULT 'pending' CHECK (brand_owner_status IN ('pending', 'approved', 'rejected')),
  revision_notes text NOT NULL DEFAULT '',
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.newsletters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day_date date UNIQUE NOT NULL REFERENCES public.calendar_days(date) ON DELETE CASCADE,
  subject_line text NOT NULL DEFAULT '',
  preview_text text NOT NULL DEFAULT '',
  full_copy text NOT NULL DEFAULT '',
  preview_image_url text,
  preview_storage_path text,
  preview_compression_info text,
  cloud_folder_url text,
  workflow_stage text NOT NULL DEFAULT 'not_started' CHECK (workflow_stage IN ('not_started', 'in_progress', 'pending_approval')),
  brand_manager_status text NOT NULL DEFAULT 'pending' CHECK (brand_manager_status IN ('pending', 'approved', 'rejected')),
  brand_owner_status text NOT NULL DEFAULT 'pending' CHECK (brand_owner_status IN ('pending', 'approved', 'rejected')),
  revision_notes text NOT NULL DEFAULT '',
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.day_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day_date date NOT NULL REFERENCES public.calendar_days(date) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  title text NOT NULL DEFAULT '',
  content text NOT NULL DEFAULT '',
  author_name text NOT NULL,
  author_email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_name text NOT NULL,
  user_email text,
  day_date date NOT NULL,
  section text NOT NULL CHECK (section IN ('header', 'meta_posts', 'paid_ads', 'newsletter', 'notes')),
  action_summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3b. Idempotent Approval Workflow & Hashtags Columns (safe for existing databases)
ALTER TABLE public.meta_posts
  ADD COLUMN IF NOT EXISTS hashtags text NOT NULL DEFAULT '#palomo1953 #palomofootwear #TimelessStyle #MensFashion #MadeToLast #ThisIsLegacy',
  ADD COLUMN IF NOT EXISTS workflow_stage text NOT NULL DEFAULT 'not_started' CHECK (workflow_stage IN ('not_started', 'in_progress', 'pending_approval')),
  ADD COLUMN IF NOT EXISTS brand_manager_status text NOT NULL DEFAULT 'pending' CHECK (brand_manager_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS brand_owner_status text NOT NULL DEFAULT 'pending' CHECK (brand_owner_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS revision_notes text NOT NULL DEFAULT '';

ALTER TABLE public.ad_campaigns
  ADD COLUMN IF NOT EXISTS workflow_stage text NOT NULL DEFAULT 'not_started' CHECK (workflow_stage IN ('not_started', 'in_progress', 'pending_approval')),
  ADD COLUMN IF NOT EXISTS brand_manager_status text NOT NULL DEFAULT 'pending' CHECK (brand_manager_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS brand_owner_status text NOT NULL DEFAULT 'pending' CHECK (brand_owner_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS revision_notes text NOT NULL DEFAULT '';

ALTER TABLE public.newsletters
  ADD COLUMN IF NOT EXISTS workflow_stage text NOT NULL DEFAULT 'not_started' CHECK (workflow_stage IN ('not_started', 'in_progress', 'pending_approval')),
  ADD COLUMN IF NOT EXISTS brand_manager_status text NOT NULL DEFAULT 'pending' CHECK (brand_manager_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS brand_owner_status text NOT NULL DEFAULT 'pending' CHECK (brand_owner_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS revision_notes text NOT NULL DEFAULT '';

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_calendar_days_date ON public.calendar_days(date);
CREATE INDEX IF NOT EXISTS idx_meta_posts_day_date ON public.meta_posts(day_date, sort_order);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_day_date ON public.ad_campaigns(day_date, sort_order);
CREATE INDEX IF NOT EXISTS idx_newsletters_day_date ON public.newsletters(day_date);
CREATE INDEX IF NOT EXISTS idx_day_notes_day_date ON public.day_notes(day_date, sort_order);
CREATE INDEX IF NOT EXISTS idx_audit_logs_day_date ON public.audit_logs(day_date, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- 5. Triggers: automatic updated_at maintenance
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_calendar_days_updated_at ON public.calendar_days;
CREATE TRIGGER trg_calendar_days_updated_at
  BEFORE UPDATE ON public.calendar_days
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_meta_posts_updated_at ON public.meta_posts;
CREATE TRIGGER trg_meta_posts_updated_at
  BEFORE UPDATE ON public.meta_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_ad_campaigns_updated_at ON public.ad_campaigns;
CREATE TRIGGER trg_ad_campaigns_updated_at
  BEFORE UPDATE ON public.ad_campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_newsletters_updated_at ON public.newsletters;
CREATE TRIGGER trg_newsletters_updated_at
  BEFORE UPDATE ON public.newsletters
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_day_notes_updated_at ON public.day_notes;
CREATE TRIGGER trg_day_notes_updated_at
  BEFORE UPDATE ON public.day_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5b. Triggers: server-side authenticated user attribution (history & audit logs)
-- Only acts when auth.uid() IS NOT NULL so SQL Editor seed inserts preserve updated_by IS NULL.
CREATE OR REPLACE FUNCTION public.current_auth_display_name()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(btrim(auth.jwt() -> 'user_metadata' ->> 'name'), ''),
    NULLIF(btrim(auth.jwt() -> 'user_metadata' ->> 'full_name'), ''),
    NULLIF(btrim(auth.jwt() -> 'user_metadata' ->> 'display_name'), ''),
    NULLIF(btrim(auth.jwt() ->> 'email'), '')
  );
$$;

CREATE OR REPLACE FUNCTION public.set_auth_updated_by()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.updated_by = COALESCE(
      NULLIF(btrim(public.current_auth_display_name()), ''),
      NULLIF(btrim(NEW.updated_by), ''),
      'Authenticated User'
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_audit_log_actor()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.user_name = COALESCE(
      NULLIF(btrim(public.current_auth_display_name()), ''),
      NULLIF(btrim(NEW.user_name), ''),
      'Authenticated User'
    );
    NEW.user_email = COALESCE(
      NULLIF(btrim(auth.jwt() ->> 'email'), ''),
      NEW.user_email
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_day_note_author()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.author_name = COALESCE(
      NULLIF(btrim(public.current_auth_display_name()), ''),
      NULLIF(btrim(NEW.author_name), ''),
      'Authenticated User'
    );
    NEW.author_email = COALESCE(
      NULLIF(btrim(auth.jwt() ->> 'email'), ''),
      NULLIF(btrim(NEW.author_email), ''),
      ''
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_calendar_days_auth_updated_by ON public.calendar_days;
CREATE TRIGGER trg_calendar_days_auth_updated_by
  BEFORE INSERT OR UPDATE ON public.calendar_days
  FOR EACH ROW
  EXECUTE FUNCTION public.set_auth_updated_by();

DROP TRIGGER IF EXISTS trg_meta_posts_auth_updated_by ON public.meta_posts;
CREATE TRIGGER trg_meta_posts_auth_updated_by
  BEFORE INSERT OR UPDATE ON public.meta_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_auth_updated_by();

DROP TRIGGER IF EXISTS trg_ad_campaigns_auth_updated_by ON public.ad_campaigns;
CREATE TRIGGER trg_ad_campaigns_auth_updated_by
  BEFORE INSERT OR UPDATE ON public.ad_campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.set_auth_updated_by();

DROP TRIGGER IF EXISTS trg_newsletters_auth_updated_by ON public.newsletters;
CREATE TRIGGER trg_newsletters_auth_updated_by
  BEFORE INSERT OR UPDATE ON public.newsletters
  FOR EACH ROW
  EXECUTE FUNCTION public.set_auth_updated_by();

DROP TRIGGER IF EXISTS trg_audit_logs_auth_actor ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_auth_actor
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_log_actor();

DROP TRIGGER IF EXISTS trg_day_notes_auth_author ON public.day_notes;
CREATE TRIGGER trg_day_notes_auth_author
  BEFORE INSERT ON public.day_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_day_note_author();

-- 6. Automatic audit_logs pruning (keep last 45 days AND at most 150 most recent entries)
CREATE OR REPLACE FUNCTION public.prune_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.audit_logs
  WHERE created_at < now() - interval '45 days';

  DELETE FROM public.audit_logs
  WHERE id NOT IN (
    SELECT id
    FROM public.audit_logs
    ORDER BY created_at DESC, id DESC
    LIMIT 150
  );

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_prune_audit_logs ON public.audit_logs;
CREATE TRIGGER trg_prune_audit_logs
  AFTER INSERT ON public.audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prune_audit_logs();

-- 7. Explicit Schema, Table & Sequence Grants + Row Level Security
-- PostgreSQL enforces BOTH object-level GRANT privileges and Row Level Security.
-- Granting schema usage and table privileges prevents "permission denied for table ..."
-- errors while keeping anon visitors read-only and allowing every authenticated team
-- member (regardless of job_title) to read and modify records.
GRANT USAGE ON SCHEMA public TO anon, authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.calendar_days,
  public.meta_posts,
  public.ad_campaigns,
  public.newsletters,
  public.day_notes,
  public.audit_logs
FROM anon;

GRANT SELECT ON TABLE
  public.calendar_days,
  public.meta_posts,
  public.ad_campaigns,
  public.newsletters,
  public.day_notes,
  public.audit_logs
TO anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.calendar_days,
  public.meta_posts,
  public.ad_campaigns,
  public.newsletters,
  public.day_notes
TO authenticated;

REVOKE UPDATE, DELETE ON TABLE public.audit_logs FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

ALTER TABLE public.calendar_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.day_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- calendar_days policies
DROP POLICY IF EXISTS "MVP allow all on calendar_days" ON public.calendar_days;
DROP POLICY IF EXISTS "Public read calendar_days" ON public.calendar_days;
DROP POLICY IF EXISTS "Authenticated insert calendar_days" ON public.calendar_days;
DROP POLICY IF EXISTS "Authenticated update calendar_days" ON public.calendar_days;
DROP POLICY IF EXISTS "Authenticated delete calendar_days" ON public.calendar_days;
CREATE POLICY "Public read calendar_days"
  ON public.calendar_days
  FOR SELECT
  TO anon, authenticated
  USING (true);
CREATE POLICY "Authenticated insert calendar_days"
  ON public.calendar_days
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update calendar_days"
  ON public.calendar_days
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete calendar_days"
  ON public.calendar_days
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);

-- meta_posts policies
DROP POLICY IF EXISTS "MVP allow all on meta_posts" ON public.meta_posts;
DROP POLICY IF EXISTS "Public read meta_posts" ON public.meta_posts;
DROP POLICY IF EXISTS "Authenticated insert meta_posts" ON public.meta_posts;
DROP POLICY IF EXISTS "Authenticated update meta_posts" ON public.meta_posts;
DROP POLICY IF EXISTS "Authenticated delete meta_posts" ON public.meta_posts;
CREATE POLICY "Public read meta_posts"
  ON public.meta_posts
  FOR SELECT
  TO anon, authenticated
  USING (true);
CREATE POLICY "Authenticated insert meta_posts"
  ON public.meta_posts
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update meta_posts"
  ON public.meta_posts
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete meta_posts"
  ON public.meta_posts
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);

-- ad_campaigns policies
DROP POLICY IF EXISTS "MVP allow all on ad_campaigns" ON public.ad_campaigns;
DROP POLICY IF EXISTS "Public read ad_campaigns" ON public.ad_campaigns;
DROP POLICY IF EXISTS "Authenticated insert ad_campaigns" ON public.ad_campaigns;
DROP POLICY IF EXISTS "Authenticated update ad_campaigns" ON public.ad_campaigns;
DROP POLICY IF EXISTS "Authenticated delete ad_campaigns" ON public.ad_campaigns;
CREATE POLICY "Public read ad_campaigns"
  ON public.ad_campaigns
  FOR SELECT
  TO anon, authenticated
  USING (true);
CREATE POLICY "Authenticated insert ad_campaigns"
  ON public.ad_campaigns
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update ad_campaigns"
  ON public.ad_campaigns
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete ad_campaigns"
  ON public.ad_campaigns
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);

-- newsletters policies
DROP POLICY IF EXISTS "MVP allow all on newsletters" ON public.newsletters;
DROP POLICY IF EXISTS "Public read newsletters" ON public.newsletters;
DROP POLICY IF EXISTS "Authenticated insert newsletters" ON public.newsletters;
DROP POLICY IF EXISTS "Authenticated update newsletters" ON public.newsletters;
DROP POLICY IF EXISTS "Authenticated delete newsletters" ON public.newsletters;
CREATE POLICY "Public read newsletters"
  ON public.newsletters
  FOR SELECT
  TO anon, authenticated
  USING (true);
CREATE POLICY "Authenticated insert newsletters"
  ON public.newsletters
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update newsletters"
  ON public.newsletters
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete newsletters"
  ON public.newsletters
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);

-- day_notes policies
DROP POLICY IF EXISTS "MVP allow all on day_notes" ON public.day_notes;
DROP POLICY IF EXISTS "Public read day_notes" ON public.day_notes;
DROP POLICY IF EXISTS "Authenticated insert day_notes" ON public.day_notes;
DROP POLICY IF EXISTS "Authenticated update day_notes" ON public.day_notes;
DROP POLICY IF EXISTS "Authenticated delete day_notes" ON public.day_notes;
CREATE POLICY "Public read day_notes"
  ON public.day_notes
  FOR SELECT
  TO anon, authenticated
  USING (true);
CREATE POLICY "Authenticated insert day_notes"
  ON public.day_notes
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update day_notes"
  ON public.day_notes
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete day_notes"
  ON public.day_notes
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);

-- audit_logs policies (append-only for authenticated users, read-only for anon)
DROP POLICY IF EXISTS "MVP allow all on audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Public read audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Authenticated insert audit_logs" ON public.audit_logs;
CREATE POLICY "Public read audit_logs"
  ON public.audit_logs
  FOR SELECT
  TO anon, authenticated
  USING (true);
CREATE POLICY "Authenticated insert audit_logs"
  ON public.audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- 8. Storage Policies for marketing-previews bucket
DROP POLICY IF EXISTS "MVP marketing-previews select" ON storage.objects;
DROP POLICY IF EXISTS "Public read marketing-previews" ON storage.objects;
CREATE POLICY "Public read marketing-previews"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'marketing-previews');

DROP POLICY IF EXISTS "MVP marketing-previews insert" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated insert marketing-previews" ON storage.objects;
CREATE POLICY "Authenticated insert marketing-previews"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'marketing-previews' AND auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MVP marketing-previews update" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated update marketing-previews" ON storage.objects;
CREATE POLICY "Authenticated update marketing-previews"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'marketing-previews' AND auth.uid() IS NOT NULL)
  WITH CHECK (bucket_id = 'marketing-previews' AND auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MVP marketing-previews delete" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated delete marketing-previews" ON storage.objects;
CREATE POLICY "Authenticated delete marketing-previews"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'marketing-previews' AND auth.uid() IS NOT NULL);

-- 9. Pre-Seeded 2027 Marketing Calendar Events (54 rows across 44 events/spans)
-- Preserves user-modified rows (WHERE public.calendar_days.updated_by IS NULL).
INSERT INTO public.calendar_days (date, title, subtitle, category, season, is_season_start, is_key_event)
VALUES
  ('2027-01-01', 'New Year''s Day', NULL, 'Holiday', 'Winter', false, true),
  ('2027-01-02', 'Winter Essentials', '(Boots 2–10 Jan)', 'Campaign ideas', 'Winter', false, false),
  ('2027-01-21', 'Welcome Edition — Fall/Winter 2027-2028 PARIS', 'PARIS', 'Trade Show / Event', 'Winter', false, true),
  ('2027-01-22', 'Welcome Edition — Fall/Winter 2027-2028 PARIS', 'PARIS', 'Trade Show / Event', 'Winter', false, true),
  ('2027-01-23', 'Welcome Edition — Fall/Winter 2027-2028 PARIS', 'PARIS', 'Trade Show / Event', 'Winter', false, true),
  ('2027-01-24', 'Welcome Edition — Fall/Winter 2027-2028 PARIS', 'PARIS', 'Trade Show / Event', 'Winter', false, true),
  ('2027-01-26', 'Welcome Edition — Fall/Winter 2027-2028 NY', 'NY', 'Trade Show / Event', 'Winter', false, true),
  ('2027-01-27', 'Welcome Edition — Fall/Winter 2027-2028 NY', 'NY', 'Trade Show / Event', 'Winter', false, true),
  ('2027-01-28', 'Welcome Edition — Fall/Winter 2027-2028 NY', 'NY', 'Trade Show / Event', 'Winter', false, true),
  ('2027-02-01', 'Gifts for Him', '(Best sellers 1–14 Feb)', 'Campaign ideas', 'Winter', false, false),
  ('2027-02-14', 'Valentine''s Day / Super Bowl', NULL, 'Retail moment', 'Winter', false, true),
  ('2027-02-15', 'Presidents'' Day', NULL, 'Holiday', 'Winter', false, false),
  ('2027-03-01', 'Spring Collection Launch', '(Loafers/suede 1–31 Mar)', 'Campaign ideas', 'Winter', false, true),
  ('2027-03-17', 'St. Patrick''s Day', NULL, 'Campaign ideas', 'Winter', false, false),
  ('2027-03-20', 'Spring begins', NULL, 'None', 'Spring', true, false),
  ('2027-03-26', 'Good Friday / Viernes santo', NULL, 'Holiday', 'Spring', false, false),
  ('2027-03-28', 'Easter Sunday', NULL, 'Retail moment', 'Spring', false, false),
  ('2027-04-01', 'Spring wedding season', '(Dress shoes 1–30 Apr)', 'Campaign ideas', 'Spring', false, false),
  ('2027-04-22', 'Earth Day', NULL, 'Campaign ideas', 'Spring', false, false),
  ('2027-05-03', 'Summer Preview', '(Boat/camps 3–31 May)', 'Campaign ideas', 'Spring', false, false),
  ('2027-05-09', 'Mother''s Day (US)', NULL, 'Retail moment', 'Spring', false, true),
  ('2027-05-31', 'Memorial Day (US)', NULL, 'Holiday', 'Spring', false, false),
  ('2027-06-01', 'Father''s Day campaign', '(Best sellers 1–20 Jun)', 'Campaign ideas', 'Spring', false, false),
  ('2027-06-20', 'Father''s Day (US)', NULL, 'Retail moment', 'Spring', false, true),
  ('2027-06-21', 'Summer begins', NULL, 'None', 'Summer', true, false),
  ('2027-06-24', 'Welcome Edition — Spring/Summer 2028 PARIS', 'PARIS', 'Trade Show / Event', 'Summer', false, true),
  ('2027-06-25', 'Welcome Edition — Spring/Summer 2028 PARIS', 'PARIS', 'Trade Show / Event', 'Summer', false, true),
  ('2027-06-26', 'Welcome Edition — Spring/Summer 2028 PARIS', 'PARIS', 'Trade Show / Event', 'Summer', false, true),
  ('2027-06-27', 'Welcome Edition — Spring/Summer 2028 PARIS', 'PARIS', 'Trade Show / Event', 'Summer', false, true),
  ('2027-07-04', 'Independence Day (US)', NULL, 'Holiday', 'Summer', false, true),
  ('2027-07-05', 'US holiday observed', NULL, 'Holiday', 'Summer', false, false),
  ('2027-07-20', 'Summer Essentials', '(20–31 Jul)', 'Campaign ideas', 'Summer', false, false),
  ('2027-07-21', 'Welcome Edition — Spring/Summer 2028 NY', 'NY', 'Trade Show / Event', 'Summer', false, true),
  ('2027-07-22', 'Welcome Edition — Spring/Summer 2028 NY', 'NY', 'Trade Show / Event', 'Summer', false, true),
  ('2027-07-23', 'Welcome Edition — Spring/Summer 2028 NY', 'NY', 'Trade Show / Event', 'Summer', false, true),
  ('2027-08-09', 'Back-to-work / fall prep', '(Loafers 9–31 Aug)', 'Campaign ideas', 'Summer', false, false),
  ('2027-09-01', 'Fall collection launch', '(Boot/suede 1–30 Sep)', 'Campaign ideas', 'Summer', false, true),
  ('2027-09-06', 'Labor Day (US)', NULL, 'Holiday', 'Summer', false, false),
  ('2027-09-23', 'Fall begins', NULL, 'None', 'Fall', true, false),
  ('2027-10-01', 'Boots/suede focus', '(Boot/suede 1–31 Oct)', 'Campaign ideas', 'Fall', false, false),
  ('2027-10-31', 'Halloween', NULL, 'Campaign ideas', 'Fall', false, false),
  ('2027-11-01', 'Holiday giftguide', '(1–30 Nov)', 'Campaign ideas', 'Fall', false, false),
  ('2027-11-11', 'Veterans Day (US) / Singles'' Day', NULL, 'Retail moment', 'Fall', false, false),
  ('2027-11-19', 'International Men''s Day', NULL, 'Campaign ideas', 'Fall', false, false),
  ('2027-11-25', 'Thanksgiving (US)', NULL, 'Holiday', 'Fall', false, true),
  ('2027-11-26', 'Black Friday', NULL, 'Retail moment', 'Fall', false, true),
  ('2027-11-27', 'Small Business Saturday', NULL, 'Retail moment', 'Fall', false, true),
  ('2027-11-29', 'Cyber Monday', NULL, 'Retail moment', 'Fall', false, true),
  ('2027-12-01', 'Holiday gifting', '(1–31 Dec)', 'Campaign ideas', 'Fall', false, false),
  ('2027-12-21', 'Winter begins', NULL, 'None', 'Winter', true, false),
  ('2027-12-24', 'Christmas Eve', NULL, 'Retail moment', 'Winter', false, false),
  ('2027-12-25', 'Christmas Day', NULL, 'Holiday', 'Winter', false, true),
  ('2027-12-26', 'Post-holiday / Boxing Day', NULL, 'Retail moment', 'Winter', false, false),
  ('2027-12-31', 'New Year''s Eve', NULL, 'Retail moment', 'Winter', false, false)
ON CONFLICT (date) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  category = EXCLUDED.category,
  season = EXCLUDED.season,
  is_season_start = EXCLUDED.is_season_start,
  is_key_event = EXCLUDED.is_key_event
WHERE public.calendar_days.updated_by IS NULL;
