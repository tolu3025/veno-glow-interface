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

-- Indexes for fast lobby browsing and live scoreboards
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

-- Enable Row Level Security
ALTER TABLE public.challenge_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_room_participants ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.challenge_rooms TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.challenge_room_participants TO authenticated;

-- RLS Policies for challenge_rooms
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

-- RLS Policies for challenge_room_participants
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

-- Enable Supabase Realtime for live lobbies & scoreboards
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

-- Atomic RPC to rank players, complete the room when ready, and award winner streak stats once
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

  -- Recompute ranks for all participants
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

  -- Process streak stats exactly once for multiplayer rooms (2+ players)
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

NOTIFY pgrst, 'reload schema';
