-- Ensure users can create, read, and update their own user_profiles row (matching either id or user_id)
-- and ensure get_top_tests ignores practice/mock test_attempts rows where test_id IS NULL.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Users can view their own profile" ON public.user_profiles;
    CREATE POLICY "Users can view their own profile"
      ON public.user_profiles
      FOR SELECT
      TO authenticated
      USING (
        user_id = auth.uid()
        OR id = auth.uid()
        OR (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
        )
      );

    DROP POLICY IF EXISTS "Users can insert their own profile" ON public.user_profiles;
    CREATE POLICY "Users can insert their own profile"
      ON public.user_profiles
      FOR INSERT
      TO authenticated
      WITH CHECK (
        user_id = auth.uid()
        OR id = auth.uid()
        OR (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
        )
      );

    DROP POLICY IF EXISTS "Users can update their own profile" ON public.user_profiles;
    CREATE POLICY "Users can update their own profile"
      ON public.user_profiles
      FOR UPDATE
      TO authenticated
      USING (
        user_id = auth.uid()
        OR id = auth.uid()
        OR (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
        )
      )
      WITH CHECK (
        user_id = auth.uid()
        OR id = auth.uid()
        OR (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
        )
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_top_tests(limit_count integer DEFAULT 5)
RETURNS TABLE(test_id uuid, count bigint)
LANGUAGE sql
STABLE
AS $$
  SELECT ta.test_id, COUNT(*)::bigint AS count
  FROM public.test_attempts ta
  WHERE ta.test_id IS NOT NULL
  GROUP BY ta.test_id
  ORDER BY count DESC
  LIMIT limit_count;
$$;
