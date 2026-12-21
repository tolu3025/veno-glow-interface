-- ============================================================================
-- VENO: Open House Cash Prize Pools & Winner Withdrawals
-- ============================================================================

-- 1. Extend challenge_rooms with host-configurable cash prize pool settings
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
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'challenge_rooms_prize_pool_ngn_check'
  ) THEN
    ALTER TABLE public.challenge_rooms
      ADD CONSTRAINT challenge_rooms_prize_pool_ngn_check CHECK (prize_pool_ngn >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'challenge_rooms_prize_status_check'
  ) THEN
    ALTER TABLE public.challenge_rooms
      ADD CONSTRAINT challenge_rooms_prize_status_check
      CHECK (prize_status IN ('none', 'pending_deposit', 'funded', 'distributed', 'refunded'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'challenge_rooms_prize_distribution_mode_check'
  ) THEN
    ALTER TABLE public.challenge_rooms
      ADD CONSTRAINT challenge_rooms_prize_distribution_mode_check
      CHECK (prize_distribution_mode IN ('winner_takes_all', 'top_2', 'top_3', 'custom'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'challenge_rooms_prize_min_players_check'
  ) THEN
    ALTER TABLE public.challenge_rooms
      ADD CONSTRAINT challenge_rooms_prize_min_players_check CHECK (prize_min_players >= 2);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_challenge_rooms_funded_prizes
  ON public.challenge_rooms (created_at DESC)
  WHERE has_prize_pool = true AND prize_status = 'funded' AND status IN ('waiting', 'in_progress');

-- Trigger to guarantee only server/service_role can mark a prize room funded or distributed
CREATE OR REPLACE FUNCTION public.enforce_challenge_room_prize_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  -- Allow service_role or internal SECURITY DEFINER functions (empty jwt role or service_role)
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
    -- Prevent client-side tampering with escrow status or funded amount
    NEW.has_prize_pool := OLD.has_prize_pool;
    NEW.prize_pool_ngn := OLD.prize_pool_ngn;
    NEW.prize_status := OLD.prize_status;
    NEW.prize_payment_ref := OLD.prize_payment_ref;
    NEW.prize_transaction_id := OLD.prize_transaction_id;
    NEW.prize_funded_at := OLD.prize_funded_at;
    NEW.rewards_processed := OLD.rewards_processed;
    -- Do not allow starting a prize room until Flutterwave deposit is confirmed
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

-- 2. Winner Prize Payout Allocations Ledger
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

-- 3. Winner Cash Withdrawal Requests Table (managed by Admin Dashboard)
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

-- Enable RLS
ALTER TABLE public.prize_payout_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prize_withdrawal_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.prize_payout_allocations TO authenticated;
GRANT SELECT ON public.prize_withdrawal_requests TO authenticated;

-- RLS for prize_payout_allocations (users view their own + room winners visible to authenticated players)
DROP POLICY IF EXISTS "Authenticated users can view room prize allocations" ON public.prize_payout_allocations;
CREATE POLICY "Authenticated users can view room prize allocations"
  ON public.prize_payout_allocations
  FOR SELECT
  TO authenticated
  USING (true);

-- RLS for prize_withdrawal_requests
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

-- Enable Realtime on prize tables so winners and admin dashboard update live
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

-- 4. Upgrade finalize_challenge_room to also distribute funded cash prize pools atomically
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
  -- Clear jwt role claim locally so our prize integrity trigger allows server-side completion updates
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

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

  -- Distribute funded Open House cash prize pool according to host's split settings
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

    -- Sum active split weights so if fewer players joined than slots, 100% of funded prize still pays out cleanly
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
        -- Give exact remaining Naira to avoid rounding dust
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

-- 5. Atomic Winner Withdrawal Request RPC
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

  -- Lock all claimable prize allocations for this user to prevent double withdrawal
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

-- 6. Atomic Admin Withdrawal Management RPC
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
    -- Return rejected prize allocations back to winner's claimable balance
    UPDATE public.prize_payout_allocations
    SET status = 'claimable'
    WHERE id = ANY(v_req.allocation_ids);
  END IF;

  RETURN to_jsonb(v_req);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_withdrawal_request(uuid, text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
