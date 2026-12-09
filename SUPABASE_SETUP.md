# Supabase Setup Guide — Team Authentication & Database Permissions

This guide explains how to:
1. Apply the **Database Permissions, RLS Policies & Attribution Triggers** fix in Supabase (resolving `permission denied for table ...` errors while keeping history attribution accurate).
2. Create **Team Member Users** in Supabase Authentication with **email, password, full name, and job title** (e.g., `Creative & Brand Director`).

---

## Part 1: Apply the Database Permissions & RLS Fix

### Why `permission denied for table ...` happens
PostgreSQL enforces **both** object-level privileges (`GRANT`) and Row Level Security (`RLS`) policies. If RLS is enabled on `calendar_days`, `meta_posts`, `ad_campaigns`, `newsletters`, `day_notes`, or `audit_logs` without explicit `GRANT USAGE ON SCHEMA public` and `GRANT SELECT, INSERT, UPDATE, DELETE` permissions for the `authenticated` role, Supabase returns:

```text
ERROR: permission denied for table calendar_days
```

The updated [`supabase-schema.sql`](./supabase-schema.sql) grants:
- **Public / `anon` visitors**: `SELECT` only (supports the public Read-Only Preview without allowing unauthenticated writes).
- **Every `authenticated` team member** (regardless of `job_title`): `SELECT, INSERT, UPDATE, DELETE` on `calendar_days`, `meta_posts`, `ad_campaigns`, `newsletters`, and `day_notes`, plus `SELECT, INSERT` on `audit_logs` and read/write access on the `marketing-previews` storage bucket.
- **Server-side attribution triggers**: automatically record the authenticated user's display name (`name` / `full_name` / `display_name` from `user_metadata`, or email fallback) into `updated_by`, `audit_logs.user_name`, and `day_notes.author_name`, while leaving pre-seeded rows untouched (`updated_by IS NULL`) when run from the SQL Editor.

### Where and How to Apply the Fix

1. Open your project in the **Supabase Dashboard**.
2. In the left sidebar, click **SQL Editor**.
3. Click **New query**.
4. **Recommended**: Copy the entire contents of [`supabase-schema.sql`](./supabase-schema.sql) from this repository, paste it into the query editor, and click **Run** (the script is idempotent and preserves any calendar days already edited by your team).

> **Alternative (Permissions, RLS & Attribution Patch Only):** If your tables and 2027 seed rows already exist and you only want to apply the permissions, RLS, storage, and attribution trigger fix, run the following SQL in **SQL Editor → New query**:

```sql
-- 1. Schema, table & sequence privileges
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

-- 2. Server-side history attribution triggers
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
  FOR EACH ROW EXECUTE FUNCTION public.set_auth_updated_by();

DROP TRIGGER IF EXISTS trg_meta_posts_auth_updated_by ON public.meta_posts;
CREATE TRIGGER trg_meta_posts_auth_updated_by
  BEFORE INSERT OR UPDATE ON public.meta_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_auth_updated_by();

DROP TRIGGER IF EXISTS trg_ad_campaigns_auth_updated_by ON public.ad_campaigns;
CREATE TRIGGER trg_ad_campaigns_auth_updated_by
  BEFORE INSERT OR UPDATE ON public.ad_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.set_auth_updated_by();

DROP TRIGGER IF EXISTS trg_newsletters_auth_updated_by ON public.newsletters;
CREATE TRIGGER trg_newsletters_auth_updated_by
  BEFORE INSERT OR UPDATE ON public.newsletters
  FOR EACH ROW EXECUTE FUNCTION public.set_auth_updated_by();

DROP TRIGGER IF EXISTS trg_audit_logs_auth_actor ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_auth_actor
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_audit_log_actor();

DROP TRIGGER IF EXISTS trg_day_notes_auth_author ON public.day_notes;
CREATE TRIGGER trg_day_notes_auth_author
  BEFORE INSERT ON public.day_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_day_note_author();

-- 3. Row Level Security policies (authenticated read/write, anon read-only)
ALTER TABLE public.calendar_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.day_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "MVP allow all on calendar_days" ON public.calendar_days;
DROP POLICY IF EXISTS "Public read calendar_days" ON public.calendar_days;
DROP POLICY IF EXISTS "Authenticated insert calendar_days" ON public.calendar_days;
DROP POLICY IF EXISTS "Authenticated update calendar_days" ON public.calendar_days;
DROP POLICY IF EXISTS "Authenticated delete calendar_days" ON public.calendar_days;
CREATE POLICY "Public read calendar_days" ON public.calendar_days FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Authenticated insert calendar_days" ON public.calendar_days FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update calendar_days" ON public.calendar_days FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete calendar_days" ON public.calendar_days FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MVP allow all on meta_posts" ON public.meta_posts;
DROP POLICY IF EXISTS "Public read meta_posts" ON public.meta_posts;
DROP POLICY IF EXISTS "Authenticated insert meta_posts" ON public.meta_posts;
DROP POLICY IF EXISTS "Authenticated update meta_posts" ON public.meta_posts;
DROP POLICY IF EXISTS "Authenticated delete meta_posts" ON public.meta_posts;
CREATE POLICY "Public read meta_posts" ON public.meta_posts FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Authenticated insert meta_posts" ON public.meta_posts FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update meta_posts" ON public.meta_posts FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete meta_posts" ON public.meta_posts FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MVP allow all on ad_campaigns" ON public.ad_campaigns;
DROP POLICY IF EXISTS "Public read ad_campaigns" ON public.ad_campaigns;
DROP POLICY IF EXISTS "Authenticated insert ad_campaigns" ON public.ad_campaigns;
DROP POLICY IF EXISTS "Authenticated update ad_campaigns" ON public.ad_campaigns;
DROP POLICY IF EXISTS "Authenticated delete ad_campaigns" ON public.ad_campaigns;
CREATE POLICY "Public read ad_campaigns" ON public.ad_campaigns FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Authenticated insert ad_campaigns" ON public.ad_campaigns FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update ad_campaigns" ON public.ad_campaigns FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete ad_campaigns" ON public.ad_campaigns FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MVP allow all on newsletters" ON public.newsletters;
DROP POLICY IF EXISTS "Public read newsletters" ON public.newsletters;
DROP POLICY IF EXISTS "Authenticated insert newsletters" ON public.newsletters;
DROP POLICY IF EXISTS "Authenticated update newsletters" ON public.newsletters;
DROP POLICY IF EXISTS "Authenticated delete newsletters" ON public.newsletters;
CREATE POLICY "Public read newsletters" ON public.newsletters FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Authenticated insert newsletters" ON public.newsletters FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update newsletters" ON public.newsletters FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete newsletters" ON public.newsletters FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MVP allow all on day_notes" ON public.day_notes;
DROP POLICY IF EXISTS "Public read day_notes" ON public.day_notes;
DROP POLICY IF EXISTS "Authenticated insert day_notes" ON public.day_notes;
DROP POLICY IF EXISTS "Authenticated update day_notes" ON public.day_notes;
DROP POLICY IF EXISTS "Authenticated delete day_notes" ON public.day_notes;
CREATE POLICY "Public read day_notes" ON public.day_notes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Authenticated insert day_notes" ON public.day_notes FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated update day_notes" ON public.day_notes FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authenticated delete day_notes" ON public.day_notes FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MVP allow all on audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Public read audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Authenticated insert audit_logs" ON public.audit_logs;
CREATE POLICY "Public read audit_logs" ON public.audit_logs FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Authenticated insert audit_logs" ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- 4. Storage bucket policies (marketing-previews)
DROP POLICY IF EXISTS "MVP marketing-previews select" ON storage.objects;
DROP POLICY IF EXISTS "Public read marketing-previews" ON storage.objects;
CREATE POLICY "Public read marketing-previews"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'marketing-previews');

DROP POLICY IF EXISTS "MVP marketing-previews insert" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated insert marketing-previews" ON storage.objects;
CREATE POLICY "Authenticated insert marketing-previews"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'marketing-previews' AND auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MVP marketing-previews update" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated update marketing-previews" ON storage.objects;
CREATE POLICY "Authenticated update marketing-previews"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'marketing-previews' AND auth.uid() IS NOT NULL)
  WITH CHECK (bucket_id = 'marketing-previews' AND auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MVP marketing-previews delete" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated delete marketing-previews" ON storage.objects;
CREATE POLICY "Authenticated delete marketing-previews"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'marketing-previews' AND auth.uid() IS NOT NULL);
```

### Verify the Permissions & Policies
1. In the Supabase Dashboard, open **Authentication → Policies** and confirm all 6 tables (`calendar_days`, `meta_posts`, `ad_campaigns`, `newsletters`, `day_notes`, `audit_logs`) show the `Public read ...` and `Authenticated ...` policies.
2. Optionally run this verification query in **SQL Editor**:

```sql
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated')
ORDER BY table_name, grantee, privilege_type;
```

You should see:
- `anon`: `SELECT` only on all 6 tables.
- `authenticated`: `DELETE`, `INSERT`, `SELECT`, `UPDATE` on `calendar_days`, `meta_posts`, `ad_campaigns`, `newsletters`, `day_notes`, and `INSERT`, `SELECT` on `audit_logs`.

---

## Part 2: Create Team Users in Supabase (Email, Password, Name & Job Title)

The application reads each user's **display name** (`name` / `full_name` / `display_name`) and **job title** (`job_title` / `role` / `title`) directly from their Supabase `user_metadata` JWT claims:
- `name` / `full_name`: Displayed in the top-right user menu, Realtime Presence badges, Day Notes author, and Change History attribution (`updated_by` and `audit_logs.user_name`).
- `job_title`: Displayed under the user's name in the header dropdown menu (for example: `Creative & Brand Director`). It does **not** restrict editing permissions—every authenticated user can edit December 2026 and all of 2027.

### Method A: Supabase Dashboard + SQL Editor (Recommended)

#### Step 1 — Create the User Login (Email & Password)
1. Open the **Supabase Dashboard**.
2. Go to **Authentication → Users**.
3. Click **Add user → Create new user**.
4. Enter the team member's **Email** (e.g., `vanessa@palomo1953.com`) and a strong **Password**.
5. Check **Auto Confirm User** so they can sign in immediately without waiting for a confirmation email.
6. Click **Create user**.

#### Step 2 — Add the User's Name and Job Title (`user_metadata`)
1. Go to **SQL Editor → New query**.
2. Run the following SQL (replace the email, full name, and job title for each team member):

```sql
UPDATE auth.users
SET raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
  'name', 'Vanessa Jimenez',
  'full_name', 'Vanessa Jimenez',
  'job_title', 'Creative & Brand Director'
)
WHERE email = 'vanessa@palomo1953.com';
```

3. Verify the metadata was saved:

```sql
SELECT
  email,
  raw_user_meta_data ->> 'name' AS name,
  raw_user_meta_data ->> 'job_title' AS job_title,
  email_confirmed_at
FROM auth.users
ORDER BY created_at DESC;
```

> **Important:** If you update `raw_user_meta_data` while a team member is already signed in, ask them to **Log Out** and **Sign In** again in the web app so their JWT refreshes with the updated name and job title.

---

### Method B: Supabase Admin API (Optional Scripted Creation)

If you prefer creating users programmatically using a server-side script with your **Service Role Key** (never expose the Service Role Key in frontend code):

```ts
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  'https://aosjiqqjwnhbibmewtby.supabase.co',
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

await supabaseAdmin.auth.admin.createUser({
  email: 'vanessa@palomo1953.com',
  password: 'ChooseAStrongPassword!',
  email_confirm: true,
  user_metadata: {
    name: 'Vanessa Jimenez',
    full_name: 'Vanessa Jimenez',
    job_title: 'Creative & Brand Director',
  },
});
```

---

## Part 3: Verify End-to-End Sign-In & Editing

1. Open the web application and confirm you are initially in **Read-Only Preview** mode (you can view all dates without signing in).
2. Click **Log In** in the top-right header and sign in with the newly created email and password.
3. Confirm:
   - Your initials, full name, and job title (e.g. `Creative & Brand Director`) appear in the header user menu.
   - Navigating to a date in **December 2026** or **2027** enables editing.
   - Saving an edit or note succeeds without `permission denied` errors, and **Change History** records your display name.
