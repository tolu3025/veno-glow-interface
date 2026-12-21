-- ============================================================================
-- VENO: Offline Study Data Rewards + Admin Data Requests Setup
-- Run this ENTIRE script once in Supabase Dashboard -> SQL Editor:
-- https://supabase.com/dashboard/project/oavauprgngpftanumlzs/sql/new
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.offline_study_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_session_id text NOT NULL,
  page text NOT NULL CHECK (page IN ('offline-courses', 'library', 'course-material-test')),
  activity_type text NOT NULL CHECK (activity_type IN ('reading', 'testing')),
  course_id text,
  course_code text,
  duration_seconds integer NOT NULL CHECK (duration_seconds >= 0 AND duration_seconds <= 43200),
  verified_interactions integer NOT NULL DEFAULT 1,
  is_activity_verified boolean NOT NULL DEFAULT true,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offline_study_sessions_user_client_unique UNIQUE (user_id, client_session_id)
);

ALTER TABLE public.offline_study_sessions
  ADD COLUMN IF NOT EXISTS verified_interactions integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_activity_verified boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_offline_study_sessions_user
  ON public.offline_study_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.network_data_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phone_number text NOT NULL,
  network_provider text NOT NULL CHECK (network_provider IN ('MTN', 'AIRTEL', 'GLO', '9MOBILE')),
  data_mb integer NOT NULL CHECK (data_mb >= 100),
  hours_spent numeric(10, 2) NOT NULL DEFAULT 0,
  rate_mb_per_hour integer NOT NULL DEFAULT 500,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'fulfilled', 'failed')),
  provider_reference text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  fulfilled_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_network_data_claims_user
  ON public.network_data_claims(user_id, created_at DESC);

ALTER TABLE public.offline_study_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_data_claims ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.offline_study_sessions TO authenticated;
GRANT SELECT, UPDATE ON public.network_data_claims TO authenticated;

DROP POLICY IF EXISTS "Users can view their own offline study sessions" ON public.offline_study_sessions;
CREATE POLICY "Users can view their own offline study sessions"
  ON public.offline_study_sessions
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert their own offline study sessions" ON public.offline_study_sessions;
CREATE POLICY "Users can insert their own offline study sessions"
  ON public.offline_study_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update their own offline study sessions" ON public.offline_study_sessions;
CREATE POLICY "Users can update their own offline study sessions"
  ON public.offline_study_sessions
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can view their own network data claims" ON public.network_data_claims;
CREATE POLICY "Users can view their own network data claims"
  ON public.network_data_claims
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins can manage network data claims" ON public.network_data_claims;
CREATE POLICY "Admins can manage network data claims"
  ON public.network_data_claims
  FOR ALL
  TO authenticated
  USING (
    (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
    )
  )
  WITH CHECK (
    (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
    )
  );

-- Authoritative RPC used by both the app and claim-network-data Edge Function
CREATE OR REPLACE FUNCTION public.calculate_offline_network_data(p_user_id uuid DEFAULT auth.uid())
RETURNS TABLE (
  reading_seconds bigint,
  testing_seconds bigint,
  total_seconds bigint,
  total_hours numeric,
  rate_mb_per_hour integer,
  earned_mb integer,
  claimed_mb integer,
  claimable_mb integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reading bigint := 0;
  v_testing bigint := 0;
  v_total bigint := 0;
  v_earned integer := 0;
  v_claimed integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN QUERY SELECT 0::bigint, 0::bigint, 0::bigint, 0::numeric, 500, 0, 0, 0;
    RETURN;
  END IF;

  SELECT
    COALESCE(SUM(
      CASE
        WHEN s.activity_type = 'reading' THEN
          LEAST(
            s.duration_seconds,
            GREATEST(60, EXTRACT(EPOCH FROM (s.ended_at - s.started_at))::integer + 15)
          )
        ELSE 0
      END
    ), 0),
    COALESCE(SUM(
      CASE
        WHEN s.activity_type = 'testing' THEN
          LEAST(
            s.duration_seconds,
            GREATEST(60, EXTRACT(EPOCH FROM (s.ended_at - s.started_at))::integer + 15)
          )
        ELSE 0
      END
    ), 0)
  INTO v_reading, v_testing
  FROM public.offline_study_sessions s
  WHERE s.user_id = p_user_id
    AND COALESCE(s.is_activity_verified, true) = true
    AND COALESCE(s.verified_interactions, 1) > 0;

  v_total := v_reading + v_testing;
  v_earned := FLOOR((v_total::numeric / 3600.0) * 500)::integer;

  SELECT COALESCE(SUM(c.data_mb), 0)::integer
  INTO v_claimed
  FROM public.network_data_claims c
  WHERE c.user_id = p_user_id
    AND c.status <> 'failed';

  RETURN QUERY SELECT
    v_reading,
    v_testing,
    v_total,
    ROUND(v_total::numeric / 3600.0, 2),
    500,
    v_earned,
    v_claimed,
    GREATEST(0, v_earned - v_claimed);
END;
$$;

GRANT EXECUTE ON FUNCTION public.calculate_offline_network_data(uuid) TO authenticated, service_role;

-- Immediately refresh Supabase PostgREST schema cache so the RPC works right away!
NOTIFY pgrst, 'reload schema';
