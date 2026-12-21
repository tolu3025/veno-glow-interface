-- ============================================================================
-- VENO: Automatic Host Prize Pool Refunds (Cancelled, Expired, or Under-Filled Rooms)
-- ============================================================================

-- 1. Allow 'prize_room_refund' in wallet_transactions.tx_type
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

-- 2. Internal helper to refund a funded prize room to the host's Student Wallet (idempotent)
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

-- 3. Atomic RPC called by Host when clicking "Close / Cancel Room"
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

-- 4. Safety trigger: even if a funded room is marked 'cancelled' via direct UPDATE, auto-refund host!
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

-- 5. RPC to auto-refund any expired or previously cancelled funded rooms owned by the current user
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

-- 6. Upgrade finalize_challenge_room so if a funded room completes with fewer than min_players, host is auto-refunded!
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
      -- Fewer players than minimum required: refund the full prize pool to the host!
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

-- 7. Immediately refund ANY already-cancelled or expired funded prize rooms right now!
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

-- 8. Also clean up '(pending)' label on completed Flutterwave deposit transactions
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
  SET
    status = 'completed',
    description = 'Wallet top-up via Flutterwave',
    metadata = jsonb_build_object('flw_transaction_id', p_flw_tx_id);

  RETURN jsonb_build_object('already_credited', false, 'wallet', to_jsonb(v_wallet));
END;
$$;

UPDATE public.wallet_transactions
SET description = 'Wallet top-up via Flutterwave'
WHERE tx_type = 'deposit'
  AND status = 'completed'
  AND description LIKE '%(pending)%';

NOTIFY pgrst, 'reload schema';
