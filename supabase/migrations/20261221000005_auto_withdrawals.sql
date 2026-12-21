-- ============================================================================
-- VENO: Automatic Flutterwave Bank Transfer Withdrawals
-- ============================================================================

-- 1. Add bank_code and Flutterwave transfer tracking columns to prize_withdrawal_requests
ALTER TABLE public.prize_withdrawal_requests
  ADD COLUMN IF NOT EXISTS bank_code text,
  ADD COLUMN IF NOT EXISTS flw_transfer_id text,
  ADD COLUMN IF NOT EXISTS auto_payout_error text;

CREATE INDEX IF NOT EXISTS idx_prize_withdrawal_requests_payout_ref
  ON public.prize_withdrawal_requests (payout_reference)
  WHERE payout_reference IS NOT NULL;

-- 2. Server-only RPC for Edge Functions / Flutterwave webhooks to settle or refund withdrawals atomically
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

  -- Idempotency: never re-process an already finalized request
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

NOTIFY pgrst, 'reload schema';
