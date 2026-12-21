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

-- ============================================================================
-- VENO: Multiplayer Open Game Rooms for Streak Challenge
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.challenge_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL UNIQUE,
  title text NOT NULL,
  host_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  host_name text NOT NULL DEFAULT 'Host',
  subject text NOT NULL,
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard', 'expert')),
  duration_seconds integer NOT NULL DEFAULT 120 CHECK (duration_seconds >= 30 AND duration_seconds <= 600),
  max_players integer NOT NULL DEFAULT 20 CHECK (max_players >= 2 AND max_players <= 100),
  is_public boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_progress', 'completed', 'cancelled')),
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  rewards_processed boolean NOT NULL DEFAULT false,
  winner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  started_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '4 hours'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.challenge_room_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.challenge_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Player',
  score integer NOT NULL DEFAULT 0 CHECK (score >= 0),
  correct_count integer NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  total_answered integer NOT NULL DEFAULT 0 CHECK (total_answered >= 0),
  time_taken_ms integer NOT NULL DEFAULT 0 CHECK (time_taken_ms >= 0),
  finished boolean NOT NULL DEFAULT false,
  rank integer,
  joined_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT challenge_room_participants_room_user_unique UNIQUE (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_challenge_rooms_open_lobby
  ON public.challenge_rooms (created_at DESC)
  WHERE is_public = true AND status IN ('waiting', 'in_progress');

CREATE INDEX IF NOT EXISTS idx_challenge_rooms_host_id
  ON public.challenge_rooms (host_id);

CREATE INDEX IF NOT EXISTS idx_challenge_rooms_room_code
  ON public.challenge_rooms (room_code);

CREATE INDEX IF NOT EXISTS idx_challenge_room_participants_leaderboard
  ON public.challenge_room_participants (room_id, score DESC, correct_count DESC, time_taken_ms ASC);

CREATE INDEX IF NOT EXISTS idx_challenge_room_participants_user_id
  ON public.challenge_room_participants (user_id);

ALTER TABLE public.challenge_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_room_participants ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.challenge_rooms TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.challenge_room_participants TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view challenge rooms" ON public.challenge_rooms;
CREATE POLICY "Authenticated users can view challenge rooms"
  ON public.challenge_rooms
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can create challenge rooms" ON public.challenge_rooms;
CREATE POLICY "Authenticated users can create challenge rooms"
  ON public.challenge_rooms
  FOR INSERT
  TO authenticated
  WITH CHECK (host_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Hosts can update their own challenge rooms" ON public.challenge_rooms;
CREATE POLICY "Hosts can update their own challenge rooms"
  ON public.challenge_rooms
  FOR UPDATE
  TO authenticated
  USING (host_id = (SELECT auth.uid()))
  WITH CHECK (host_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Hosts can delete their own challenge rooms" ON public.challenge_rooms;
CREATE POLICY "Hosts can delete their own challenge rooms"
  ON public.challenge_rooms
  FOR DELETE
  TO authenticated
  USING (host_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Authenticated users can view room participants" ON public.challenge_room_participants;
CREATE POLICY "Authenticated users can view room participants"
  ON public.challenge_room_participants
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can join rooms as themselves" ON public.challenge_room_participants;
CREATE POLICY "Authenticated users can join rooms as themselves"
  ON public.challenge_room_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can update their own room progress" ON public.challenge_room_participants;
CREATE POLICY "Users can update their own room progress"
  ON public.challenge_room_participants
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can leave rooms they joined" ON public.challenge_room_participants;
CREATE POLICY "Users can leave rooms they joined"
  ON public.challenge_room_participants
  FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.challenge_rooms REPLICA IDENTITY FULL;
ALTER TABLE public.challenge_room_participants REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.challenge_rooms;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.challenge_room_participants;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.finalize_challenge_room(
  p_room_id uuid,
  p_force_complete boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.challenge_rooms%ROWTYPE;
  v_total_players integer := 0;
  v_finished_players integer := 0;
  v_winner_id uuid := NULL;
  v_should_complete boolean := false;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_participant RECORD;
  v_stats RECORD;
  v_new_streak integer;
  v_best_streak integer;
  v_total_wins integer;
  v_total_challenges integer;
BEGIN
  SELECT * INTO v_room
  FROM public.challenge_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Room not found');
  END IF;

  WITH ranked AS (
    SELECT
      id,
      ROW_NUMBER() OVER (
        ORDER BY score DESC, correct_count DESC, time_taken_ms ASC, joined_at ASC
      ) AS computed_rank
    FROM public.challenge_room_participants
    WHERE room_id = p_room_id
  )
  UPDATE public.challenge_room_participants p
  SET rank = r.computed_rank
  FROM ranked r
  WHERE p.id = r.id;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE finished = true)
  INTO v_total_players, v_finished_players
  FROM public.challenge_room_participants
  WHERE room_id = p_room_id;

  SELECT user_id INTO v_winner_id
  FROM public.challenge_room_participants
  WHERE room_id = p_room_id
  ORDER BY score DESC, correct_count DESC, time_taken_ms ASC, joined_at ASC
  LIMIT 1;

  v_should_complete := (
    v_room.status = 'completed'
    OR (v_total_players > 0 AND v_finished_players >= v_total_players)
    OR (p_force_complete AND v_room.host_id = (SELECT auth.uid()))
    OR (v_room.started_at IS NOT NULL AND now() > v_room.started_at + make_interval(secs => v_room.duration_seconds + 20))
  );

  IF v_should_complete AND v_room.status <> 'completed' THEN
    UPDATE public.challenge_rooms
    SET
      status = 'completed',
      winner_id = v_winner_id,
      completed_at = COALESCE(completed_at, now())
    WHERE id = p_room_id;
  END IF;

  IF v_should_complete AND NOT v_room.rewards_processed AND v_total_players >= 2 THEN
    FOR v_participant IN
      SELECT user_id, rank
      FROM public.challenge_room_participants
      WHERE room_id = p_room_id
    LOOP
      SELECT * INTO v_stats
      FROM public.user_challenge_stats
      WHERE user_id = v_participant.user_id;

      IF FOUND THEN
        v_new_streak := COALESCE(v_stats.current_streak, 0);
        v_best_streak := COALESCE(v_stats.highest_streak, 0);
        v_total_wins := COALESCE(v_stats.total_wins, 0);
        v_total_challenges := COALESCE(v_stats.total_challenges, 0) + 1;

        IF v_stats.last_challenge_date IS NOT NULL
           AND (v_today - v_stats.last_challenge_date::date) > 1 THEN
          v_new_streak := 0;
        END IF;

        IF v_participant.user_id = v_winner_id THEN
          v_new_streak := v_new_streak + 1;
          v_total_wins := v_total_wins + 1;
          IF v_new_streak > v_best_streak THEN
            v_best_streak := v_new_streak;
          END IF;
        END IF;

        UPDATE public.user_challenge_stats
        SET
          current_streak = v_new_streak,
          highest_streak = v_best_streak,
          total_wins = v_total_wins,
          total_challenges = v_total_challenges,
          last_challenge_date = v_today,
          updated_at = now()
        WHERE user_id = v_participant.user_id;
      ELSE
        INSERT INTO public.user_challenge_stats (
          user_id,
          current_streak,
          highest_streak,
          total_wins,
          total_challenges,
          last_challenge_date
        ) VALUES (
          v_participant.user_id,
          CASE WHEN v_participant.user_id = v_winner_id THEN 1 ELSE 0 END,
          CASE WHEN v_participant.user_id = v_winner_id THEN 1 ELSE 0 END,
          CASE WHEN v_participant.user_id = v_winner_id THEN 1 ELSE 0 END,
          1,
          v_today
        );
      END IF;
    END LOOP;

    UPDATE public.challenge_rooms
    SET rewards_processed = true
    WHERE id = p_room_id;
  END IF;

  RETURN jsonb_build_object(
    'completed', v_should_complete,
    'winner_id', v_winner_id,
    'total_players', v_total_players,
    'finished_players', v_finished_players
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.finalize_challenge_room(uuid, boolean) TO authenticated, service_role;

-- Immediately refresh Supabase PostgREST schema cache so all tables and RPCs work right away!
NOTIFY pgrst, 'reload schema';
