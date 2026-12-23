-- Fix PL/pgSQL OUT-variable vs column name ambiguity ("column reference 'id' is ambiguous")
-- in public.update_my_profile_identity while keeping the exact same return signature.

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

  INSERT INTO public.profiles AS pr (id, email, username, display_name, avatar_url, updated_at)
  VALUES (
    v_user_id,
    v_user_email,
    v_clean_username,
    COALESCE(v_clean_display, v_clean_username),
    v_clean_avatar,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    username = COALESCE(v_clean_username, pr.username),
    display_name = CASE
      WHEN p_display_name IS NOT NULL THEN COALESCE(v_clean_display, pr.display_name)
      ELSE COALESCE(pr.display_name, v_clean_username)
    END,
    avatar_url = CASE
      WHEN p_avatar_url IS NOT NULL THEN v_clean_avatar
      ELSE pr.avatar_url
    END,
    updated_at = NOW();

  RETURN QUERY
  SELECT pr.id, pr.username, pr.display_name, pr.avatar_url
  FROM public.profiles pr
  WHERE pr.id = v_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_my_profile_identity(TEXT, TEXT, TEXT) TO authenticated;
