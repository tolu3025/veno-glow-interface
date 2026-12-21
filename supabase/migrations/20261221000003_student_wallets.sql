-- ============================================================================
-- VENO: Personal Student Cash Wallet (Deposit, Instant Prize Funding, Withdraw)
-- ============================================================================

-- 1. Student Wallets Table (1 row per user)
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

-- 2. Immutable Wallet Transaction Ledger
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

-- Track wallet source on withdrawal requests for clean settlement/refunds
ALTER TABLE public.prize_withdrawal_requests
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'wallet';

-- Enable RLS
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

-- Admins can audit wallets & transactions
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

-- Enable Realtime on wallets & transactions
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

-- Migrate any existing claimable prize allocations into student_wallets cleanly (idempotent)
INSERT INTO public.student_wallets (user_id, available_balance_ngn, total_won_ngn)
SELECT
  user_id,
  COALESCE(SUM(amount_ngn) FILTER (WHERE status = 'claimable'), 0)::integer,
  COALESCE(SUM(amount_ngn) FILTER (WHERE status <> 'cancelled'), 0)::integer
FROM public.prize_payout_allocations
GROUP BY user_id
ON CONFLICT (user_id) DO NOTHING;

-- 3. Server-only RPC to credit a verified Flutterwave deposit idempotently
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

  -- Idempotency check by tx_ref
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
  SET status = 'completed', metadata = jsonb_build_object('flw_transaction_id', p_flw_tx_id);

  RETURN jsonb_build_object('already_credited', false, 'wallet', to_jsonb(v_wallet));
END;
$$;

GRANT EXECUTE ON FUNCTION public.credit_student_wallet_deposit(uuid, integer, text, text) TO service_role;

-- 4. Host 1-Tap RPC: Fund an Open House Prize Room directly from Host's Student Wallet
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

-- 5. Update finalize_challenge_room so prize winnings are credited directly into each winner's student_wallets!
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

  -- Distribute funded Open House cash prize directly into each winning student's wallet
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

      -- Credit the student's personal cash wallet immediately on newly allocated prize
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

-- 6. Atomic Student Wallet Withdrawal Request RPC (supports partial or full wallet withdrawal)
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

  -- Lock wallet row to prevent race conditions or double-withdrawal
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

  -- Mark any claimable prize allocations as withdrawal_requested when emptying balance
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

-- 7. Upgrade admin_update_withdrawal_request so Paid/Rejected settles or refunds student_wallets atomically!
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
    -- Refund exact amount back into student's available wallet balance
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

NOTIFY pgrst, 'reload schema';
