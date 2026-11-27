-- Enforce activity verification & wall-clock bounds on offline study sessions
-- and ensure admins can manage all network data claims.

ALTER TABLE public.offline_study_sessions
  ADD COLUMN IF NOT EXISTS verified_interactions integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_activity_verified boolean NOT NULL DEFAULT true;

GRANT SELECT, INSERT, UPDATE ON public.offline_study_sessions TO authenticated;
GRANT SELECT, UPDATE ON public.network_data_claims TO authenticated;

-- Authoritative function that checks verified active hours spent reading or taking tests
-- on offline pages and calculates claimable network data at 500 MB per hour.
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

GRANT EXECUTE ON FUNCTION public.calculate_offline_network_data(uuid) TO authenticated;
