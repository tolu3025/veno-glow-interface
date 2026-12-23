-- =============================================================================
-- Usernames, Default Funny Avatars & Custom Avatar Upload Storage
-- =============================================================================

-- 1. Add unique case-insensitive username column to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_username_format_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_username_format_check
      CHECK (
        username IS NULL
        OR username ~ '^[a-z0-9_]{3,20}$'
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower_unique
  ON public.profiles (LOWER(username))
  WHERE username IS NOT NULL;

-- 2. Store participant avatar_url on challenge_room_participants for live lobbies & leaderboards
ALTER TABLE public.challenge_room_participants
  ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- 3. Public-readable profile identity helper: check username availability
CREATE OR REPLACE FUNCTION public.is_username_available(p_username TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_clean TEXT;
  v_me UUID := auth.uid();
BEGIN
  v_clean := LOWER(TRIM(BOTH '@' FROM COALESCE(p_username, '')));
  IF v_clean !~ '^[a-z0-9_]{3,20}$' THEN
    RETURN FALSE;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE LOWER(p.username) = v_clean
      AND (v_me IS NULL OR p.id <> v_me)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_username_available(TEXT) TO anon, authenticated;

-- 4. Atomic profile identity updater (username + display_name + avatar_url)
CREATE OR REPLACE FUNCTION public.update_my_profile_identity(
  p_username TEXT DEFAULT NULL,
  p_display_name TEXT DEFAULT NULL,
  p_avatar_url TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_clean_username TEXT;
  v_clean_display TEXT;
  v_clean_avatar TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT u.email INTO v_user_email
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF p_username IS NOT NULL AND TRIM(p_username) <> '' THEN
    v_clean_username := LOWER(TRIM(BOTH '@' FROM TRIM(p_username)));
    IF v_clean_username !~ '^[a-z0-9_]{3,20}$' THEN
      RAISE EXCEPTION 'Username must be 3-20 characters using only lowercase letters, numbers, and underscores.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.profiles pr
      WHERE LOWER(pr.username) = v_clean_username
        AND pr.id <> v_user_id
    ) THEN
      RAISE EXCEPTION 'That username is already taken. Please choose another one.';
    END IF;
  END IF;

  IF p_display_name IS NOT NULL THEN
    v_clean_display := NULLIF(TRIM(p_display_name), '');
  END IF;

  IF p_avatar_url IS NOT NULL THEN
    v_clean_avatar := NULLIF(TRIM(p_avatar_url), '');
  END IF;

  INSERT INTO public.profiles (id, email, username, display_name, avatar_url, updated_at)
  VALUES (
    v_user_id,
    v_user_email,
    v_clean_username,
    COALESCE(v_clean_display, v_clean_username),
    v_clean_avatar,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    username = COALESCE(v_clean_username, public.profiles.username),
    display_name = CASE
      WHEN p_display_name IS NOT NULL THEN COALESCE(v_clean_display, public.profiles.display_name)
      ELSE COALESCE(public.profiles.display_name, v_clean_username)
    END,
    avatar_url = CASE
      WHEN p_avatar_url IS NOT NULL THEN v_clean_avatar
      ELSE public.profiles.avatar_url
    END,
    updated_at = NOW();

  RETURN QUERY
  SELECT pr.id, pr.username, pr.display_name, pr.avatar_url
  FROM public.profiles pr
  WHERE pr.id = v_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_my_profile_identity(TEXT, TEXT, TEXT) TO authenticated;

-- 5. Create public Supabase Storage bucket for custom uploaded user avatars
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  TRUE,
  3145728,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = TRUE,
  file_size_limit = 3145728,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

-- Storage RLS policies for avatars bucket (public read, owner-scoped write/delete)
DROP POLICY IF EXISTS "Public can view avatars" ON storage.objects;
CREATE POLICY "Public can view avatars"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users can upload own avatar" ON storage.objects;
CREATE POLICY "Users can upload own avatar"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

DROP POLICY IF EXISTS "Users can update own avatar" ON storage.objects;
CREATE POLICY "Users can update own avatar"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

DROP POLICY IF EXISTS "Users can delete own avatar" ON storage.objects;
CREATE POLICY "Users can delete own avatar"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );
