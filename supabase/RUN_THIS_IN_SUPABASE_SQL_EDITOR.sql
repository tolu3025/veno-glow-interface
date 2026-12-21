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

-- ============================================================================
-- VENO: Open House Cash Prize Pools & Winner Withdrawals
-- ============================================================================

ALTER TABLE public.challenge_rooms
  ADD COLUMN IF NOT EXISTS has_prize_pool boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS prize_pool_ngn integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prize_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS prize_distribution_mode text NOT NULL DEFAULT 'winner_takes_all',
  ADD COLUMN IF NOT EXISTS prize_splits jsonb NOT NULL DEFAULT '[100]'::jsonb,
  ADD COLUMN IF NOT EXISTS prize_min_players integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS prize_payment_ref text,
  ADD COLUMN IF NOT EXISTS prize_transaction_id text,
  ADD COLUMN IF NOT EXISTS prize_funded_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'challenge_rooms_prize_pool_ngn_check') THEN
    ALTER TABLE public.challenge_rooms ADD CONSTRAINT challenge_rooms_prize_pool_ngn_check CHECK (prize_pool_ngn >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'challenge_rooms_prize_status_check') THEN
    ALTER TABLE public.challenge_rooms ADD CONSTRAINT challenge_rooms_prize_status_check CHECK (prize_status IN ('none', 'pending_deposit', 'funded', 'distributed', 'refunded'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'challenge_rooms_prize_distribution_mode_check') THEN
    ALTER TABLE public.challenge_rooms ADD CONSTRAINT challenge_rooms_prize_distribution_mode_check CHECK (prize_distribution_mode IN ('winner_takes_all', 'top_2', 'top_3', 'custom'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'challenge_rooms_prize_min_players_check') THEN
    ALTER TABLE public.challenge_rooms ADD CONSTRAINT challenge_rooms_prize_min_players_check CHECK (prize_min_players >= 2);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_challenge_rooms_funded_prizes
  ON public.challenge_rooms (created_at DESC)
  WHERE has_prize_pool = true AND prize_status = 'funded' AND status IN ('waiting', 'in_progress');

CREATE OR REPLACE FUNCTION public.enforce_challenge_room_prize_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF v_jwt_role = '' OR v_jwt_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.has_prize_pool THEN
      IF NEW.prize_pool_ngn < 500 THEN
        RAISE EXCEPTION 'Minimum prize pool deposit is ₦500';
      END IF;
      NEW.prize_status := 'pending_deposit';
      NEW.prize_transaction_id := NULL;
      NEW.prize_funded_at := NULL;
    ELSE
      NEW.prize_pool_ngn := 0;
      NEW.prize_status := 'none';
      NEW.prize_transaction_id := NULL;
      NEW.prize_funded_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.has_prize_pool := OLD.has_prize_pool;
    NEW.prize_pool_ngn := OLD.prize_pool_ngn;
    NEW.prize_status := OLD.prize_status;
    NEW.prize_payment_ref := OLD.prize_payment_ref;
    NEW.prize_transaction_id := OLD.prize_transaction_id;
    NEW.prize_funded_at := OLD.prize_funded_at;
    NEW.rewards_processed := OLD.rewards_processed;
    IF OLD.has_prize_pool AND OLD.prize_status <> 'funded' AND NEW.status = 'in_progress' THEN
      RAISE EXCEPTION 'Complete the prize pool deposit before starting this room';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_challenge_room_prize_integrity ON public.challenge_rooms;
CREATE TRIGGER trg_challenge_room_prize_integrity
  BEFORE INSERT OR UPDATE ON public.challenge_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_challenge_room_prize_integrity();

CREATE TABLE IF NOT EXISTS public.prize_payout_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.challenge_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Winner',
  rank integer NOT NULL CHECK (rank >= 1),
  share_percent integer NOT NULL CHECK (share_percent > 0 AND share_percent <= 100),
  amount_ngn integer NOT NULL CHECK (amount_ngn > 0),
  status text NOT NULL DEFAULT 'claimable' CHECK (status IN ('claimable', 'withdrawal_requested', 'paid', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prize_payout_allocations_room_user_unique UNIQUE (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_prize_payout_allocations_user_status
  ON public.prize_payout_allocations (user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prize_payout_allocations_room_id
  ON public.prize_payout_allocations (room_id);

CREATE TABLE IF NOT EXISTS public.prize_withdrawal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email text,
  user_name text,
  amount_ngn integer NOT NULL CHECK (amount_ngn >= 100),
  bank_name text NOT NULL,
  account_number text NOT NULL,
  account_name text NOT NULL,
  allocation_ids uuid[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'paid', 'rejected')),
  payout_reference text,
  admin_note text,
  processed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_prize_withdrawal_requests_user
  ON public.prize_withdrawal_requests (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prize_withdrawal_requests_status
  ON public.prize_withdrawal_requests (status, created_at DESC);

ALTER TABLE public.prize_payout_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prize_withdrawal_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.prize_payout_allocations TO authenticated;
GRANT SELECT ON public.prize_withdrawal_requests TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view room prize allocations" ON public.prize_payout_allocations;
CREATE POLICY "Authenticated users can view room prize allocations"
  ON public.prize_payout_allocations
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can view their own prize withdrawal requests" ON public.prize_withdrawal_requests;
CREATE POLICY "Users can view their own prize withdrawal requests"
  ON public.prize_withdrawal_requests
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Admins can view all prize withdrawal requests" ON public.prize_withdrawal_requests;
CREATE POLICY "Admins can view all prize withdrawal requests"
  ON public.prize_withdrawal_requests
  FOR SELECT
  TO authenticated
  USING (
    (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
    )
  );

ALTER TABLE public.prize_payout_allocations REPLICA IDENTITY FULL;
ALTER TABLE public.prize_withdrawal_requests REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.prize_payout_allocations;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.prize_withdrawal_requests;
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
  v_splits integer[];
  v_split_count integer;
  v_eligible_winners integer;
  v_active_split_sum integer := 0;
  v_idx integer;
  v_share_pct integer;
  v_prize_amt integer;
  v_distributed_total integer := 0;
  v_prizes_distributed boolean := false;
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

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

  IF v_should_complete
     AND v_room.has_prize_pool = true
     AND v_room.prize_status = 'funded'
     AND v_room.prize_pool_ngn > 0
     AND v_total_players >= GREATEST(2, COALESCE(v_room.prize_min_players, 2)) THEN

    SELECT ARRAY(
      SELECT (elem::text)::integer
      FROM jsonb_array_elements(COALESCE(v_room.prize_splits, '[100]'::jsonb)) elem
      WHERE (elem::text)::integer > 0
    ) INTO v_splits;

    IF v_splits IS NULL OR array_length(v_splits, 1) IS NULL THEN
      v_splits := ARRAY[100];
    END IF;

    v_split_count := array_length(v_splits, 1);
    v_eligible_winners := LEAST(v_split_count, v_total_players);

    v_active_split_sum := 0;
    FOR v_idx IN 1..v_eligible_winners LOOP
      v_active_split_sum := v_active_split_sum + v_splits[v_idx];
    END LOOP;

    IF v_active_split_sum <= 0 THEN
      v_active_split_sum := 100;
    END IF;

    v_idx := 0;
    FOR v_participant IN
      SELECT user_id, display_name, rank
      FROM public.challenge_room_participants
      WHERE room_id = p_room_id
      ORDER BY rank ASC, score DESC, time_taken_ms ASC
      LIMIT v_eligible_winners
    LOOP
      v_idx := v_idx + 1;
      v_share_pct := GREATEST(1, ROUND((v_splits[v_idx]::numeric / v_active_split_sum::numeric) * 100)::integer);

      IF v_idx = v_eligible_winners THEN
        v_prize_amt := GREATEST(1, v_room.prize_pool_ngn - v_distributed_total);
      ELSE
        v_prize_amt := GREATEST(1, FLOOR((v_room.prize_pool_ngn::numeric * v_splits[v_idx]::numeric) / v_active_split_sum::numeric)::integer);
      END IF;

      v_distributed_total := v_distributed_total + v_prize_amt;

      INSERT INTO public.prize_payout_allocations (
        room_id,
        user_id,
        display_name,
        rank,
        share_percent,
        amount_ngn,
        status
      ) VALUES (
        p_room_id,
        v_participant.user_id,
        v_participant.display_name,
        v_idx,
        v_share_pct,
        v_prize_amt,
        'claimable'
      )
      ON CONFLICT (room_id, user_id) DO NOTHING;
    END LOOP;

    UPDATE public.challenge_rooms
    SET prize_status = 'distributed'
    WHERE id = p_room_id;

    v_prizes_distributed := true;
  END IF;

  RETURN jsonb_build_object(
    'completed', v_should_complete,
    'winner_id', v_winner_id,
    'total_players', v_total_players,
    'finished_players', v_finished_players,
    'prizes_distributed', v_prizes_distributed
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.finalize_challenge_room(uuid, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.request_prize_withdrawal(
  p_bank_name text,
  p_account_number text,
  p_account_name text,
  p_user_email text DEFAULT NULL,
  p_user_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_alloc_ids uuid[];
  v_total_amount integer := 0;
  v_request public.prize_withdrawal_requests%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF trim(COALESCE(p_bank_name, '')) = '' OR trim(COALESCE(p_account_number, '')) = '' OR trim(COALESCE(p_account_name, '')) = '' THEN
    RAISE EXCEPTION 'Bank name, account number, and account name are required';
  END IF;

  IF length(regexp_replace(p_account_number, '\D', '', 'g')) < 10 THEN
    RAISE EXCEPTION 'Please enter a valid 10-digit bank account number';
  END IF;

  SELECT
    ARRAY_AGG(id),
    COALESCE(SUM(amount_ngn), 0)::integer
  INTO v_alloc_ids, v_total_amount
  FROM (
    SELECT id, amount_ngn
    FROM public.prize_payout_allocations
    WHERE user_id = v_user_id
      AND status = 'claimable'
    FOR UPDATE
  ) locked_rows;

  IF v_alloc_ids IS NULL OR array_length(v_alloc_ids, 1) IS NULL OR v_total_amount < 100 THEN
    RAISE EXCEPTION 'You need at least ₦100 in claimable winnings to request a withdrawal';
  END IF;

  UPDATE public.prize_payout_allocations
  SET status = 'withdrawal_requested'
  WHERE id = ANY(v_alloc_ids);

  INSERT INTO public.prize_withdrawal_requests (
    user_id,
    user_email,
    user_name,
    amount_ngn,
    bank_name,
    account_number,
    account_name,
    allocation_ids,
    status
  ) VALUES (
    v_user_id,
    COALESCE(NULLIF(trim(p_user_email), ''), auth.jwt() ->> 'email'),
    NULLIF(trim(p_user_name), ''),
    v_total_amount,
    trim(p_bank_name),
    regexp_replace(p_account_number, '\s+', '', 'g'),
    trim(p_account_name),
    v_alloc_ids,
    'pending'
  )
  RETURNING * INTO v_request;

  RETURN to_jsonb(v_request);
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_prize_withdrawal(text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_withdrawal_request(
  p_request_id uuid,
  p_status text,
  p_payout_reference text DEFAULT NULL,
  p_admin_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := (SELECT auth.uid());
  v_is_admin boolean := false;
  v_req public.prize_withdrawal_requests%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT (
    (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = v_admin_id
        AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
    )
  ) INTO v_is_admin;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  IF p_status NOT IN ('processing', 'paid', 'rejected') THEN
    RAISE EXCEPTION 'Invalid status: %', p_status;
  END IF;

  SELECT * INTO v_req
  FROM public.prize_withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Withdrawal request not found';
  END IF;

  UPDATE public.prize_withdrawal_requests
  SET
    status = p_status,
    payout_reference = CASE
      WHEN p_status = 'paid' THEN COALESCE(NULLIF(trim(p_payout_reference), ''), payout_reference)
      ELSE payout_reference
    END,
    admin_note = CASE
      WHEN p_admin_note IS NOT NULL THEN NULLIF(trim(p_admin_note), '')
      ELSE admin_note
    END,
    processed_by = v_admin_id,
    processed_at = CASE
      WHEN p_status IN ('paid', 'rejected') THEN now()
      ELSE processed_at
    END
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  IF p_status = 'paid' AND array_length(v_req.allocation_ids, 1) > 0 THEN
    UPDATE public.prize_payout_allocations
    SET status = 'paid'
    WHERE id = ANY(v_req.allocation_ids);
  ELSIF p_status = 'rejected' AND array_length(v_req.allocation_ids, 1) > 0 THEN
    UPDATE public.prize_payout_allocations
    SET status = 'claimable'
    WHERE id = ANY(v_req.allocation_ids);
  END IF;

  RETURN to_jsonb(v_req);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_withdrawal_request(uuid, text, text, text) TO authenticated;

-- ============================================================================
-- VENO: Personal Student Cash Wallet (Deposit, Instant Prize Funding, Withdraw)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.student_wallets (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  available_balance_ngn integer NOT NULL DEFAULT 0 CHECK (available_balance_ngn >= 0),
  pending_withdrawal_ngn integer NOT NULL DEFAULT 0 CHECK (pending_withdrawal_ngn >= 0),
  total_deposited_ngn integer NOT NULL DEFAULT 0 CHECK (total_deposited_ngn >= 0),
  total_won_ngn integer NOT NULL DEFAULT 0 CHECK (total_won_ngn >= 0),
  total_withdrawn_ngn integer NOT NULL DEFAULT 0 CHECK (total_withdrawn_ngn >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tx_type text NOT NULL CHECK (
    tx_type IN (
      'deposit',
      'prize_win',
      'prize_room_funding',
      'withdrawal_request',
      'withdrawal_paid',
      'withdrawal_refund'
    )
  ),
  amount_ngn integer NOT NULL CHECK (amount_ngn > 0),
  direction text NOT NULL CHECK (direction IN ('credit', 'debit')),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed')),
  reference text UNIQUE,
  description text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user
  ON public.wallet_transactions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_reference
  ON public.wallet_transactions (reference)
  WHERE reference IS NOT NULL;

ALTER TABLE public.prize_withdrawal_requests
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'wallet';

ALTER TABLE public.student_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.student_wallets TO authenticated;
GRANT SELECT ON public.wallet_transactions TO authenticated;

DROP POLICY IF EXISTS "Users can view their own student wallet" ON public.student_wallets;
CREATE POLICY "Users can view their own student wallet"
  ON public.student_wallets
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can view their own wallet transactions" ON public.wallet_transactions;
CREATE POLICY "Users can view their own wallet transactions"
  ON public.wallet_transactions
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Admins can view all student wallets" ON public.student_wallets;
CREATE POLICY "Admins can view all student wallets"
  ON public.student_wallets
  FOR SELECT
  TO authenticated
  USING (
    (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
    )
  );

DROP POLICY IF EXISTS "Admins can view all wallet transactions" ON public.wallet_transactions;
CREATE POLICY "Admins can view all wallet transactions"
  ON public.wallet_transactions
  FOR SELECT
  TO authenticated
  USING (
    (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
    )
  );

ALTER TABLE public.student_wallets REPLICA IDENTITY FULL;
ALTER TABLE public.wallet_transactions REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.student_wallets;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.wallet_transactions;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

INSERT INTO public.student_wallets (user_id, available_balance_ngn, total_won_ngn)
SELECT
  user_id,
  COALESCE(SUM(amount_ngn) FILTER (WHERE status = 'claimable'), 0)::integer,
  COALESCE(SUM(amount_ngn) FILTER (WHERE status <> 'cancelled'), 0)::integer
FROM public.prize_payout_allocations
GROUP BY user_id
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.credit_student_wallet_deposit(
  p_user_id uuid,
  p_amount_ngn integer,
  p_reference text,
  p_flw_tx_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_id uuid;
  v_wallet public.student_wallets%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_amount_ngn IS NULL OR p_amount_ngn <= 0 THEN
    RAISE EXCEPTION 'Invalid deposit parameters';
  END IF;

  IF p_reference IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.wallet_transactions
    WHERE reference = p_reference
      AND status = 'completed'
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      SELECT * INTO v_wallet FROM public.student_wallets WHERE user_id = p_user_id;
      RETURN jsonb_build_object('already_credited', true, 'wallet', to_jsonb(v_wallet));
    END IF;
  END IF;

  INSERT INTO public.student_wallets (user_id, available_balance_ngn, total_deposited_ngn)
  VALUES (p_user_id, p_amount_ngn, p_amount_ngn)
  ON CONFLICT (user_id) DO UPDATE
  SET
    available_balance_ngn = public.student_wallets.available_balance_ngn + EXCLUDED.available_balance_ngn,
    total_deposited_ngn = public.student_wallets.total_deposited_ngn + EXCLUDED.total_deposited_ngn,
    updated_at = now()
  RETURNING * INTO v_wallet;

  INSERT INTO public.wallet_transactions (
    user_id,
    tx_type,
    amount_ngn,
    direction,
    status,
    reference,
    description,
    metadata
  ) VALUES (
    p_user_id,
    'deposit',
    p_amount_ngn,
    'credit',
    'completed',
    p_reference,
    'Wallet top-up via Flutterwave',
    jsonb_build_object('flw_transaction_id', p_flw_tx_id)
  )
  ON CONFLICT (reference) DO UPDATE
  SET status = 'completed', description = 'Wallet top-up via Flutterwave', metadata = jsonb_build_object('flw_transaction_id', p_flw_tx_id);

  RETURN jsonb_build_object('already_credited', false, 'wallet', to_jsonb(v_wallet));
END;
$$;

GRANT EXECUTE ON FUNCTION public.credit_student_wallet_deposit(uuid, integer, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.fund_prize_room_from_wallet(
  p_room_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_room public.challenge_rooms%ROWTYPE;
  v_wallet public.student_wallets%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  SELECT * INTO v_room
  FROM public.challenge_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.host_id <> v_user_id THEN
    RAISE EXCEPTION 'Only the room host can fund this prize room';
  END IF;

  IF NOT v_room.has_prize_pool OR v_room.prize_pool_ngn < 500 THEN
    RAISE EXCEPTION 'Minimum prize pool is ₦500';
  END IF;

  IF v_room.prize_status <> 'pending_deposit' THEN
    RAISE EXCEPTION 'This prize pool is already funded or closed';
  END IF;

  SELECT * INTO v_wallet
  FROM public.student_wallets
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.available_balance_ngn < v_room.prize_pool_ngn THEN
    RAISE EXCEPTION 'Insufficient wallet balance. Please deposit funds first.';
  END IF;

  UPDATE public.student_wallets
  SET
    available_balance_ngn = available_balance_ngn - v_room.prize_pool_ngn,
    updated_at = now()
  WHERE user_id = v_user_id
  RETURNING * INTO v_wallet;

  UPDATE public.challenge_rooms
  SET
    prize_status = 'funded',
    prize_payment_ref = 'wallet_' || v_room.id::text,
    prize_transaction_id = 'wallet_escrow',
    prize_funded_at = now()
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  INSERT INTO public.wallet_transactions (
    user_id,
    tx_type,
    amount_ngn,
    direction,
    status,
    reference,
    description,
    metadata
  ) VALUES (
    v_user_id,
    'prize_room_funding',
    v_room.prize_pool_ngn,
    'debit',
    'completed',
    'room_fund_' || v_room.id::text,
    'Funded Open House Prize Room (' || v_room.room_code || ')',
    jsonb_build_object('room_id', v_room.id, 'room_code', v_room.room_code)
  );

  RETURN jsonb_build_object(
    'success', true,
    'room_code', v_room.room_code,
    'available_balance_ngn', v_wallet.available_balance_ngn
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.fund_prize_room_from_wallet(uuid) TO authenticated;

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
  v_splits integer[];
  v_split_count integer;
  v_eligible_winners integer;
  v_active_split_sum integer := 0;
  v_idx integer;
  v_share_pct integer;
  v_prize_amt integer;
  v_distributed_total integer := 0;
  v_prizes_distributed boolean := false;
  v_inserted_alloc_id uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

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

  IF v_should_complete
     AND v_room.has_prize_pool = true
     AND v_room.prize_status = 'funded'
     AND v_room.prize_pool_ngn > 0
     AND v_total_players >= GREATEST(2, COALESCE(v_room.prize_min_players, 2)) THEN

    SELECT ARRAY(
      SELECT (elem::text)::integer
      FROM jsonb_array_elements(COALESCE(v_room.prize_splits, '[100]'::jsonb)) elem
      WHERE (elem::text)::integer > 0
    ) INTO v_splits;

    IF v_splits IS NULL OR array_length(v_splits, 1) IS NULL THEN
      v_splits := ARRAY[100];
    END IF;

    v_split_count := array_length(v_splits, 1);
    v_eligible_winners := LEAST(v_split_count, v_total_players);

    v_active_split_sum := 0;
    FOR v_idx IN 1..v_eligible_winners LOOP
      v_active_split_sum := v_active_split_sum + v_splits[v_idx];
    END LOOP;

    IF v_active_split_sum <= 0 THEN
      v_active_split_sum := 100;
    END IF;

    v_idx := 0;
    FOR v_participant IN
      SELECT user_id, display_name, rank
      FROM public.challenge_room_participants
      WHERE room_id = p_room_id
      ORDER BY rank ASC, score DESC, time_taken_ms ASC
      LIMIT v_eligible_winners
    LOOP
      v_idx := v_idx + 1;
      v_share_pct := GREATEST(1, ROUND((v_splits[v_idx]::numeric / v_active_split_sum::numeric) * 100)::integer);

      IF v_idx = v_eligible_winners THEN
        v_prize_amt := GREATEST(1, v_room.prize_pool_ngn - v_distributed_total);
      ELSE
        v_prize_amt := GREATEST(1, FLOOR((v_room.prize_pool_ngn::numeric * v_splits[v_idx]::numeric) / v_active_split_sum::numeric)::integer);
      END IF;

      v_distributed_total := v_distributed_total + v_prize_amt;

      v_inserted_alloc_id := NULL;
      INSERT INTO public.prize_payout_allocations (
        room_id,
        user_id,
        display_name,
        rank,
        share_percent,
        amount_ngn,
        status
      ) VALUES (
        p_room_id,
        v_participant.user_id,
        v_participant.display_name,
        v_idx,
        v_share_pct,
        v_prize_amt,
        'claimable'
      )
      ON CONFLICT (room_id, user_id) DO NOTHING
      RETURNING id INTO v_inserted_alloc_id;

      IF v_inserted_alloc_id IS NOT NULL THEN
        INSERT INTO public.student_wallets (user_id, available_balance_ngn, total_won_ngn)
        VALUES (v_participant.user_id, v_prize_amt, v_prize_amt)
        ON CONFLICT (user_id) DO UPDATE
        SET
          available_balance_ngn = public.student_wallets.available_balance_ngn + EXCLUDED.available_balance_ngn,
          total_won_ngn = public.student_wallets.total_won_ngn + EXCLUDED.total_won_ngn,
          updated_at = now();

        INSERT INTO public.wallet_transactions (
          user_id,
          tx_type,
          amount_ngn,
          direction,
          status,
          reference,
          description,
          metadata
        ) VALUES (
          v_participant.user_id,
          'prize_win',
          v_prize_amt,
          'credit',
          'completed',
          'prize_win_' || v_inserted_alloc_id::text,
          'Won #' || v_idx || ' prize in ' || v_room.title,
          jsonb_build_object('room_id', p_room_id, 'room_code', v_room.room_code, 'rank', v_idx)
        )
        ON CONFLICT (reference) DO NOTHING;
      END IF;
    END LOOP;

    UPDATE public.challenge_rooms
    SET prize_status = 'distributed'
    WHERE id = p_room_id;

    v_prizes_distributed := true;
  END IF;

  RETURN jsonb_build_object(
    'completed', v_should_complete,
    'winner_id', v_winner_id,
    'total_players', v_total_players,
    'finished_players', v_finished_players,
    'prizes_distributed', v_prizes_distributed
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.finalize_challenge_room(uuid, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.request_wallet_withdrawal(
  p_amount_ngn integer,
  p_bank_name text,
  p_account_number text,
  p_account_name text,
  p_user_email text DEFAULT NULL,
  p_user_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_wallet public.student_wallets%ROWTYPE;
  v_request public.prize_withdrawal_requests%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_amount_ngn IS NULL OR p_amount_ngn < 100 THEN
    RAISE EXCEPTION 'Minimum withdrawal amount is ₦100';
  END IF;

  IF trim(COALESCE(p_bank_name, '')) = '' OR trim(COALESCE(p_account_number, '')) = '' OR trim(COALESCE(p_account_name, '')) = '' THEN
    RAISE EXCEPTION 'Bank name, account number, and account name are required';
  END IF;

  IF length(regexp_replace(p_account_number, '\D', '', 'g')) < 10 THEN
    RAISE EXCEPTION 'Please enter a valid 10-digit bank account number';
  END IF;

  SELECT * INTO v_wallet
  FROM public.student_wallets
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.available_balance_ngn < p_amount_ngn THEN
    RAISE EXCEPTION 'Insufficient wallet balance for this withdrawal';
  END IF;

  UPDATE public.student_wallets
  SET
    available_balance_ngn = available_balance_ngn - p_amount_ngn,
    pending_withdrawal_ngn = pending_withdrawal_ngn + p_amount_ngn,
    updated_at = now()
  WHERE user_id = v_user_id;

  UPDATE public.prize_payout_allocations
  SET status = 'withdrawal_requested'
  WHERE user_id = v_user_id
    AND status = 'claimable';

  INSERT INTO public.prize_withdrawal_requests (
    user_id,
    user_email,
    user_name,
    amount_ngn,
    bank_name,
    account_number,
    account_name,
    allocation_ids,
    source,
    status
  ) VALUES (
    v_user_id,
    COALESCE(NULLIF(trim(p_user_email), ''), auth.jwt() ->> 'email'),
    NULLIF(trim(p_user_name), ''),
    p_amount_ngn,
    trim(p_bank_name),
    regexp_replace(p_account_number, '\s+', '', 'g'),
    trim(p_account_name),
    '{}',
    'wallet',
    'pending'
  )
  RETURNING * INTO v_request;

  INSERT INTO public.wallet_transactions (
    user_id,
    tx_type,
    amount_ngn,
    direction,
    status,
    reference,
    description,
    metadata
  ) VALUES (
    v_user_id,
    'withdrawal_request',
    p_amount_ngn,
    'debit',
    'pending',
    'wd_req_' || v_request.id::text,
    'Bank withdrawal request to ' || trim(p_bank_name) || ' (' || right(regexp_replace(p_account_number, '\D', '', 'g'), 4) || ')',
    jsonb_build_object('withdrawal_id', v_request.id, 'bank_name', trim(p_bank_name))
  );

  RETURN to_jsonb(v_request);
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_wallet_withdrawal(integer, text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_withdrawal_request(
  p_request_id uuid,
  p_status text,
  p_payout_reference text DEFAULT NULL,
  p_admin_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := (SELECT auth.uid());
  v_is_admin boolean := false;
  v_req public.prize_withdrawal_requests%ROWTYPE;
  v_prev_status text;
BEGIN
  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT (
    (auth.jwt() ->> 'email') = 'williamsbenjaminacc@gmail.com'
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = v_admin_id
        AND ur.role IN ('admin'::app_role, 'superadmin'::app_role)
    )
  ) INTO v_is_admin;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  IF p_status NOT IN ('processing', 'paid', 'rejected') THEN
    RAISE EXCEPTION 'Invalid status: %', p_status;
  END IF;

  SELECT * INTO v_req
  FROM public.prize_withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Withdrawal request not found';
  END IF;

  v_prev_status := v_req.status;

  UPDATE public.prize_withdrawal_requests
  SET
    status = p_status,
    payout_reference = CASE
      WHEN p_status = 'paid' THEN COALESCE(NULLIF(trim(p_payout_reference), ''), payout_reference)
      ELSE payout_reference
    END,
    admin_note = CASE
      WHEN p_admin_note IS NOT NULL THEN NULLIF(trim(p_admin_note), '')
      ELSE admin_note
    END,
    processed_by = v_admin_id,
    processed_at = CASE
      WHEN p_status IN ('paid', 'rejected') THEN now()
      ELSE processed_at
    END
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  IF v_prev_status IN ('pending', 'processing') AND p_status = 'paid' THEN
    UPDATE public.student_wallets
    SET
      pending_withdrawal_ngn = GREATEST(0, pending_withdrawal_ngn - v_req.amount_ngn),
      total_withdrawn_ngn = total_withdrawn_ngn + v_req.amount_ngn,
      updated_at = now()
    WHERE user_id = v_req.user_id;

    UPDATE public.wallet_transactions
    SET status = 'completed'
    WHERE reference = 'wd_req_' || v_req.id::text;

    IF array_length(v_req.allocation_ids, 1) > 0 THEN
      UPDATE public.prize_payout_allocations
      SET status = 'paid'
      WHERE id = ANY(v_req.allocation_ids);
    ELSE
      UPDATE public.prize_payout_allocations
      SET status = 'paid'
      WHERE user_id = v_req.user_id AND status = 'withdrawal_requested';
    END IF;

  ELSIF v_prev_status IN ('pending', 'processing') AND p_status = 'rejected' THEN
    INSERT INTO public.student_wallets (user_id, available_balance_ngn)
    VALUES (v_req.user_id, v_req.amount_ngn)
    ON CONFLICT (user_id) DO UPDATE
    SET
      pending_withdrawal_ngn = GREATEST(0, public.student_wallets.pending_withdrawal_ngn - v_req.amount_ngn),
      available_balance_ngn = public.student_wallets.available_balance_ngn + v_req.amount_ngn,
      updated_at = now();

    UPDATE public.wallet_transactions
    SET status = 'failed'
    WHERE reference = 'wd_req_' || v_req.id::text;

    INSERT INTO public.wallet_transactions (
      user_id,
      tx_type,
      amount_ngn,
      direction,
      status,
      reference,
      description,
      metadata
    ) VALUES (
      v_req.user_id,
      'withdrawal_refund',
      v_req.amount_ngn,
      'credit',
      'completed',
      'wd_refund_' || v_req.id::text,
      'Withdrawal rejected — refunded to wallet' || COALESCE(' (' || v_req.admin_note || ')', ''),
      jsonb_build_object('withdrawal_id', v_req.id)
    )
    ON CONFLICT (reference) DO NOTHING;

    IF array_length(v_req.allocation_ids, 1) > 0 THEN
      UPDATE public.prize_payout_allocations
      SET status = 'claimable'
      WHERE id = ANY(v_req.allocation_ids);
    END IF;
  END IF;

  RETURN to_jsonb(v_req);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_withdrawal_request(uuid, text, text, text) TO authenticated;

-- ============================================================================
-- VENO: Automatic Host Prize Pool Refunds (Cancelled, Expired, or Under-Filled Rooms)
-- ============================================================================

ALTER TABLE public.wallet_transactions
  DROP CONSTRAINT IF EXISTS wallet_transactions_tx_type_check;

ALTER TABLE public.wallet_transactions
  ADD CONSTRAINT wallet_transactions_tx_type_check CHECK (
    tx_type IN (
      'deposit',
      'prize_win',
      'prize_room_funding',
      'prize_room_refund',
      'withdrawal_request',
      'withdrawal_paid',
      'withdrawal_refund'
    )
  );

CREATE OR REPLACE FUNCTION public.internal_refund_prize_room(
  p_room_id uuid,
  p_reason text DEFAULT 'Cancelled Prize Room'
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.challenge_rooms%ROWTYPE;
  v_refund_ref text;
  v_existing_tx uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  SELECT * INTO v_room
  FROM public.challenge_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF NOT COALESCE(v_room.has_prize_pool, false)
     OR COALESCE(v_room.prize_pool_ngn, 0) <= 0
     OR v_room.prize_status <> 'funded' THEN
    RETURN 0;
  END IF;

  v_refund_ref := 'room_refund_' || v_room.id::text;

  SELECT id INTO v_existing_tx
  FROM public.wallet_transactions
  WHERE reference = v_refund_ref
  LIMIT 1;

  UPDATE public.challenge_rooms
  SET prize_status = 'refunded'
  WHERE id = v_room.id;

  IF v_existing_tx IS NOT NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.student_wallets (user_id, available_balance_ngn)
  VALUES (v_room.host_id, v_room.prize_pool_ngn)
  ON CONFLICT (user_id) DO UPDATE
  SET
    available_balance_ngn = public.student_wallets.available_balance_ngn + EXCLUDED.available_balance_ngn,
    updated_at = now();

  INSERT INTO public.wallet_transactions (
    user_id,
    tx_type,
    amount_ngn,
    direction,
    status,
    reference,
    description,
    metadata
  ) VALUES (
    v_room.host_id,
    'prize_room_refund',
    v_room.prize_pool_ngn,
    'credit',
    'completed',
    v_refund_ref,
    p_reason || ' (' || v_room.room_code || ') — refunded to wallet',
    jsonb_build_object('room_id', v_room.id, 'room_code', v_room.room_code)
  )
  ON CONFLICT (reference) DO NOTHING;

  RETURN v_room.prize_pool_ngn;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_challenge_room(
  p_room_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_room public.challenge_rooms%ROWTYPE;
  v_refunded integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  SELECT * INTO v_room
  FROM public.challenge_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.host_id <> v_user_id THEN
    RAISE EXCEPTION 'Only the room host can cancel this room';
  END IF;

  IF v_room.status = 'completed' OR v_room.prize_status = 'distributed' THEN
    RAISE EXCEPTION 'Cannot cancel a completed room whose prizes have already been distributed';
  END IF;

  IF v_room.status <> 'cancelled' THEN
    UPDATE public.challenge_rooms
    SET status = 'cancelled'
    WHERE id = p_room_id;
  END IF;

  IF COALESCE(v_room.has_prize_pool, false)
     AND v_room.prize_status = 'funded'
     AND COALESCE(v_room.prize_pool_ngn, 0) > 0 THEN
    v_refunded := public.internal_refund_prize_room(p_room_id, 'Cancelled Prize Room');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'room_id', p_room_id,
    'refunded_ngn', v_refunded
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_challenge_room(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.auto_refund_cancelled_prize_room()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'cancelled'
     AND COALESCE(NEW.has_prize_pool, false) = true
     AND OLD.prize_status = 'funded'
     AND COALESCE(NEW.prize_pool_ngn, 0) > 0 THEN
    PERFORM public.internal_refund_prize_room(NEW.id, 'Cancelled Prize Room');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_refund_cancelled_prize_room ON public.challenge_rooms;
CREATE TRIGGER trg_auto_refund_cancelled_prize_room
  AFTER UPDATE OF status ON public.challenge_rooms
  FOR EACH ROW
  WHEN (NEW.status = 'cancelled')
  EXECUTE FUNCTION public.auto_refund_cancelled_prize_room();

CREATE OR REPLACE FUNCTION public.claim_expired_prize_room_refunds()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_row RECORD;
  v_total_refunded integer := 0;
  v_count integer := 0;
  v_amt integer;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('refunded_count', 0, 'refunded_ngn', 0);
  END IF;

  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  FOR v_row IN
    SELECT id, status
    FROM public.challenge_rooms
    WHERE host_id = v_user_id
      AND has_prize_pool = true
      AND prize_status = 'funded'
      AND prize_pool_ngn > 0
      AND (
        status = 'cancelled'
        OR (status = 'waiting' AND expires_at < now())
      )
  LOOP
    IF v_row.status = 'waiting' THEN
      UPDATE public.challenge_rooms
      SET status = 'cancelled'
      WHERE id = v_row.id;
    END IF;

    v_amt := public.internal_refund_prize_room(
      v_row.id,
      CASE WHEN v_row.status = 'cancelled' THEN 'Cancelled Prize Room' ELSE 'Expired Prize Room' END
    );

    IF v_amt > 0 THEN
      v_total_refunded := v_total_refunded + v_amt;
      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'refunded_count', v_count,
    'refunded_ngn', v_total_refunded
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_expired_prize_room_refunds() TO authenticated;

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
  v_splits integer[];
  v_split_count integer;
  v_eligible_winners integer;
  v_active_split_sum integer := 0;
  v_idx integer;
  v_share_pct integer;
  v_prize_amt integer;
  v_distributed_total integer := 0;
  v_prizes_distributed boolean := false;
  v_refunded_ngn integer := 0;
  v_inserted_alloc_id uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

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

  IF v_should_complete
     AND v_room.has_prize_pool = true
     AND v_room.prize_status = 'funded'
     AND v_room.prize_pool_ngn > 0 THEN

    IF v_total_players >= GREATEST(2, COALESCE(v_room.prize_min_players, 2)) THEN
      SELECT ARRAY(
        SELECT (elem::text)::integer
        FROM jsonb_array_elements(COALESCE(v_room.prize_splits, '[100]'::jsonb)) elem
        WHERE (elem::text)::integer > 0
      ) INTO v_splits;

      IF v_splits IS NULL OR array_length(v_splits, 1) IS NULL THEN
        v_splits := ARRAY[100];
      END IF;

      v_split_count := array_length(v_splits, 1);
      v_eligible_winners := LEAST(v_split_count, v_total_players);

      v_active_split_sum := 0;
      FOR v_idx IN 1..v_eligible_winners LOOP
        v_active_split_sum := v_active_split_sum + v_splits[v_idx];
      END LOOP;

      IF v_active_split_sum <= 0 THEN
        v_active_split_sum := 100;
      END IF;

      v_idx := 0;
      FOR v_participant IN
        SELECT user_id, display_name, rank
        FROM public.challenge_room_participants
        WHERE room_id = p_room_id
        ORDER BY rank ASC, score DESC, time_taken_ms ASC
        LIMIT v_eligible_winners
      LOOP
        v_idx := v_idx + 1;
        v_share_pct := GREATEST(1, ROUND((v_splits[v_idx]::numeric / v_active_split_sum::numeric) * 100)::integer);

        IF v_idx = v_eligible_winners THEN
          v_prize_amt := GREATEST(1, v_room.prize_pool_ngn - v_distributed_total);
        ELSE
          v_prize_amt := GREATEST(1, FLOOR((v_room.prize_pool_ngn::numeric * v_splits[v_idx]::numeric) / v_active_split_sum::numeric)::integer);
        END IF;

        v_distributed_total := v_distributed_total + v_prize_amt;

        v_inserted_alloc_id := NULL;
        INSERT INTO public.prize_payout_allocations (
          room_id,
          user_id,
          display_name,
          rank,
          share_percent,
          amount_ngn,
          status
        ) VALUES (
          p_room_id,
          v_participant.user_id,
          v_participant.display_name,
          v_idx,
          v_share_pct,
          v_prize_amt,
          'claimable'
        )
        ON CONFLICT (room_id, user_id) DO NOTHING
        RETURNING id INTO v_inserted_alloc_id;

        IF v_inserted_alloc_id IS NOT NULL THEN
          INSERT INTO public.student_wallets (user_id, available_balance_ngn, total_won_ngn)
          VALUES (v_participant.user_id, v_prize_amt, v_prize_amt)
          ON CONFLICT (user_id) DO UPDATE
          SET
            available_balance_ngn = public.student_wallets.available_balance_ngn + EXCLUDED.available_balance_ngn,
            total_won_ngn = public.student_wallets.total_won_ngn + EXCLUDED.total_won_ngn,
            updated_at = now();

          INSERT INTO public.wallet_transactions (
            user_id,
            tx_type,
            amount_ngn,
            direction,
            status,
            reference,
            description,
            metadata
          ) VALUES (
            v_participant.user_id,
            'prize_win',
            v_prize_amt,
            'credit',
            'completed',
            'prize_win_' || v_inserted_alloc_id::text,
            'Won #' || v_idx || ' prize in ' || v_room.title,
            jsonb_build_object('room_id', p_room_id, 'room_code', v_room.room_code, 'rank', v_idx)
          )
          ON CONFLICT (reference) DO NOTHING;
        END IF;
      END LOOP;

      UPDATE public.challenge_rooms
      SET prize_status = 'distributed'
      WHERE id = p_room_id;

      v_prizes_distributed := true;
    ELSE
      v_refunded_ngn := public.internal_refund_prize_room(
        p_room_id,
        'Prize Room ended below minimum players'
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'completed', v_should_complete,
    'winner_id', v_winner_id,
    'total_players', v_total_players,
    'finished_players', v_finished_players,
    'prizes_distributed', v_prizes_distributed,
    'refunded_ngn', v_refunded_ngn
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.finalize_challenge_room(uuid, boolean) TO authenticated, service_role;

DO $$
DECLARE
  v_room RECORD;
BEGIN
  FOR v_room IN
    SELECT id, status
    FROM public.challenge_rooms
    WHERE has_prize_pool = true
      AND prize_status = 'funded'
      AND prize_pool_ngn > 0
      AND (
        status = 'cancelled'
        OR (status = 'waiting' AND expires_at < now())
      )
  LOOP
    PERFORM public.internal_refund_prize_room(
      v_room.id,
      CASE WHEN v_room.status = 'cancelled' THEN 'Cancelled Prize Room' ELSE 'Expired Prize Room' END
    );
  END LOOP;
END $$;

-- ============================================================================
-- VENO: Automatic Flutterwave Bank Transfer Withdrawals
-- ============================================================================

ALTER TABLE public.prize_withdrawal_requests
  ADD COLUMN IF NOT EXISTS bank_code text,
  ADD COLUMN IF NOT EXISTS flw_transfer_id text,
  ADD COLUMN IF NOT EXISTS auto_payout_error text;

CREATE INDEX IF NOT EXISTS idx_prize_withdrawal_requests_payout_ref
  ON public.prize_withdrawal_requests (payout_reference)
  WHERE payout_reference IS NOT NULL;

CREATE OR REPLACE FUNCTION public.settle_wallet_withdrawal(
  p_request_id uuid,
  p_status text,
  p_payout_reference text DEFAULT NULL,
  p_flw_transfer_id text DEFAULT NULL,
  p_admin_note text DEFAULT NULL,
  p_auto_payout_error text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.prize_withdrawal_requests%ROWTYPE;
  v_prev_status text;
BEGIN
  IF p_status NOT IN ('pending', 'processing', 'paid', 'rejected') THEN
    RAISE EXCEPTION 'Invalid withdrawal status: %', p_status;
  END IF;

  SELECT * INTO v_req
  FROM public.prize_withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Withdrawal request not found';
  END IF;

  v_prev_status := v_req.status;

  IF v_prev_status IN ('paid', 'rejected') THEN
    RETURN to_jsonb(v_req);
  END IF;

  UPDATE public.prize_withdrawal_requests
  SET
    status = p_status,
    payout_reference = COALESCE(NULLIF(trim(p_payout_reference), ''), payout_reference),
    flw_transfer_id = COALESCE(NULLIF(trim(p_flw_transfer_id), ''), flw_transfer_id),
    admin_note = CASE
      WHEN p_admin_note IS NOT NULL THEN NULLIF(trim(p_admin_note), '')
      ELSE admin_note
    END,
    auto_payout_error = CASE
      WHEN p_status IN ('processing', 'paid') THEN NULL
      WHEN p_auto_payout_error IS NOT NULL THEN NULLIF(trim(p_auto_payout_error), '')
      ELSE auto_payout_error
    END,
    processed_at = CASE
      WHEN p_status IN ('paid', 'rejected') THEN now()
      ELSE processed_at
    END
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  IF p_status = 'paid' THEN
    UPDATE public.student_wallets
    SET
      pending_withdrawal_ngn = GREATEST(0, pending_withdrawal_ngn - v_req.amount_ngn),
      total_withdrawn_ngn = total_withdrawn_ngn + v_req.amount_ngn,
      updated_at = now()
    WHERE user_id = v_req.user_id;

    UPDATE public.wallet_transactions
    SET
      status = 'completed',
      description = 'Bank withdrawal paid to ' || v_req.bank_name || ' (' || right(regexp_replace(v_req.account_number, '\D', '', 'g'), 4) || ')'
    WHERE reference = 'wd_req_' || v_req.id::text;

    IF array_length(v_req.allocation_ids, 1) > 0 THEN
      UPDATE public.prize_payout_allocations
      SET status = 'paid'
      WHERE id = ANY(v_req.allocation_ids);
    ELSE
      UPDATE public.prize_payout_allocations
      SET status = 'paid'
      WHERE user_id = v_req.user_id AND status = 'withdrawal_requested';
    END IF;

  ELSIF p_status = 'rejected' THEN
    INSERT INTO public.student_wallets (user_id, available_balance_ngn)
    VALUES (v_req.user_id, v_req.amount_ngn)
    ON CONFLICT (user_id) DO UPDATE
    SET
      pending_withdrawal_ngn = GREATEST(0, public.student_wallets.pending_withdrawal_ngn - v_req.amount_ngn),
      available_balance_ngn = public.student_wallets.available_balance_ngn + v_req.amount_ngn,
      updated_at = now();

    UPDATE public.wallet_transactions
    SET status = 'failed'
    WHERE reference = 'wd_req_' || v_req.id::text;

    INSERT INTO public.wallet_transactions (
      user_id,
      tx_type,
      amount_ngn,
      direction,
      status,
      reference,
      description,
      metadata
    ) VALUES (
      v_req.user_id,
      'withdrawal_refund',
      v_req.amount_ngn,
      'credit',
      'completed',
      'wd_refund_' || v_req.id::text,
      'Withdrawal failed — refunded to wallet' || COALESCE(' (' || v_req.admin_note || ')', ''),
      jsonb_build_object('withdrawal_id', v_req.id)
    )
    ON CONFLICT (reference) DO NOTHING;

    IF array_length(v_req.allocation_ids, 1) > 0 THEN
      UPDATE public.prize_payout_allocations
      SET status = 'claimable'
      WHERE id = ANY(v_req.allocation_ids);
    END IF;
  END IF;

  RETURN to_jsonb(v_req);
END;
$$;

GRANT EXECUTE ON FUNCTION public.settle_wallet_withdrawal(uuid, text, text, text, text, text) TO service_role;

-- Immediately refresh Supabase PostgREST schema cache so all tables and RPCs work right away!
NOTIFY pgrst, 'reload schema';
