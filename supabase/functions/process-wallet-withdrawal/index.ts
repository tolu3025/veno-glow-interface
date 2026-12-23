import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Official Flutterwave /v3/banks/NG codes (NOT Paystack codes!)
const BANK_NAME_TO_CODE: Array<[string, string]> = [
  ['opay', '100004'],
  ['palmpay', '100033'],
  ['kuda', '090267'],
  ['moniepoint', '50515'],
  ['gtbank', '058'],
  ['guaranty trust', '058'],
  ['access', '044'],
  ['zenith', '057'],
  ['first bank', '011'],
  ['uba', '033'],
  ['united bank for africa', '033'],
  ['fidelity', '070'],
  ['fcmb', '214'],
  ['first city', '214'],
  ['wema', '035'],
  ['alat', '035'],
  ['sterling', '232'],
  ['stanbic', '221'],
  ['union bank', '032'],
  ['polaris', '076'],
  ['ecobank', '050'],
  ['keystone', '082'],
  ['providus', '101'],
  ['unity bank', '215'],
  ['jaiz', '301'],
];

const LEGACY_BAD_CODES: Record<string, string> = {
  '999992': '100004', // OPay on Flutterwave is 100004
  '999991': '100033', // PalmPay on Flutterwave is 100033
  '50211': '090267',  // Kuda on Flutterwave is 090267
};

async function resolveFlutterwaveBankCode(
  bankName: string,
  explicitCode: string | null | undefined,
  flutterwaveSecretKey?: string
): Promise<string | null> {
  const cleanedExplicit = (explicitCode || '').trim();
  if (cleanedExplicit) {
    if (LEGACY_BAD_CODES[cleanedExplicit]) {
      return LEGACY_BAD_CODES[cleanedExplicit];
    }
    return cleanedExplicit;
  }

  const lower = (bankName || '').trim().toLowerCase();
  if (!lower) return null;

  // 1. Check live Flutterwave NG banks directory first so code always matches Flutterwave's exact code
  if (flutterwaveSecretKey) {
    try {
      const res = await fetch('https://api.flutterwave.com/v3/banks/NG', {
        headers: { Authorization: `Bearer ${flutterwaveSecretKey}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.status === 'success' && Array.isArray(json.data)) {
        const exact = json.data.find(
          (b: any) => String(b.name || '').trim().toLowerCase() === lower
        );
        if (exact?.code) return String(exact.code).trim();

        const partial = json.data.find((b: any) => {
          const n = String(b.name || '').trim().toLowerCase();
          return n.includes(lower) || lower.includes(n);
        });
        if (partial?.code) return String(partial.code).trim();
      }
    } catch (err) {
      console.warn('Live Flutterwave bank lookup skipped:', err);
    }
  }

  // 2. Fallback to verified Flutterwave bank code map
  for (const [needle, code] of BANK_NAME_TO_CODE) {
    if (lower.includes(needle)) return code;
  }
  return null;
}

function isMerchantFundingError(message: string): boolean {
  const lower = (message || '').toLowerCase();
  return (
    lower.includes('insufficient funds') ||
    lower.includes('customer wallet') ||
    lower.includes('not enough') ||
    lower.includes('not enabled') ||
    lower.includes('ip whitelist')
  );
}

function isInvalidAccountError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('invalid account') ||
    lower.includes('account number') ||
    lower.includes('account_bank') ||
    lower.includes('beneficiary') ||
    lower.includes('could not resolve') ||
    lower.includes('account does not exist')
  );
}

async function sendAdminAlertEmail(
  supabaseUrl: string,
  anonKey: string,
  payload: Record<string, unknown>
) {
  try {
    await fetch(`${supabaseUrl}/functions/v1/notify-withdrawal-request`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.warn('Non-blocking admin alert email failed:', err);
  }
}

async function executeFlutterwaveTransfer(params: {
  adminClient: ReturnType<typeof createClient>;
  flutterwaveSecretKey: string;
  supabaseUrl: string;
  requestRow: any;
  bankCode: string;
  isRetry?: boolean;
}) {
  const { adminClient, flutterwaveSecretKey, supabaseUrl, requestRow, bankCode, isRetry } = params;
  const transferRef = isRetry
    ? `veno_wd_${requestRow.id}_${Date.now()}`
    : `veno_wd_${requestRow.id}`;

  const transferPayload = {
    account_bank: bankCode,
    account_number: String(requestRow.account_number).replace(/\D/g, ''),
    amount: Number(requestRow.amount_ngn),
    narration: `Veno Wallet Payout - ${requestRow.account_name || 'Student'}`.slice(0, 100),
    currency: 'NGN',
    reference: transferRef,
    callback_url: `${supabaseUrl}/functions/v1/flutterwave-callback`,
    debit_currency: 'NGN',
    meta: {
      withdrawal_request_id: requestRow.id,
      user_id: requestRow.user_id,
    },
  };

  console.log('Dispatching automatic Flutterwave transfer:', {
    requestId: requestRow.id,
    bankCode,
    amount: transferPayload.amount,
    reference: transferRef,
  });

  const flwRes = await fetch('https://api.flutterwave.com/v3/transfers', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${flutterwaveSecretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(transferPayload),
  });

  const flwData = await flwRes.json().catch(() => ({}));
  console.log('Flutterwave transfer response:', {
    httpStatus: flwRes.status,
    status: flwData?.status,
    transferStatus: flwData?.data?.status,
    transferId: flwData?.data?.id,
    message: flwData?.message,
  });

  if (flwRes.ok && flwData?.status === 'success' && flwData?.data) {
    const flwStatus = String(flwData.data.status || '').toUpperCase();
    const flwTransferId = flwData.data.id ? String(flwData.data.id) : null;
    const flwRef = String(flwData.data.reference || transferRef);

    if (flwStatus === 'SUCCESSFUL') {
      const { data: settled } = await adminClient.rpc('settle_wallet_withdrawal', {
        p_request_id: requestRow.id,
        p_status: 'paid',
        p_payout_reference: flwRef,
        p_flw_transfer_id: flwTransferId,
        p_admin_note: 'Paid automatically via Flutterwave',
      });
      return {
        autoStatus: 'paid' as const,
        request: settled || requestRow,
        message: 'Bank transfer completed automatically!',
      };
    }

    if (flwStatus === 'FAILED') {
      const failMsg = String(flwData.data.complete_message || flwData.message || 'Transfer failed');
      if (isMerchantFundingError(failMsg)) {
        const { data: queued } = await adminClient.rpc('settle_wallet_withdrawal', {
          p_request_id: requestRow.id,
          p_status: 'pending',
          p_payout_reference: flwRef,
          p_flw_transfer_id: flwTransferId,
          p_admin_note: 'Queued for payout — top up Flutterwave Available Balance or pay manually',
          p_auto_payout_error: failMsg,
        });
        return {
          autoStatus: 'queued_for_admin' as const,
          request: queued || requestRow,
          error: failMsg,
          message: 'Withdrawal submitted! Your transfer is queued and will land within 10 mins to 1 hr.',
        };
      }
      const { data: refunded } = await adminClient.rpc('settle_wallet_withdrawal', {
        p_request_id: requestRow.id,
        p_status: 'rejected',
        p_payout_reference: flwRef,
        p_flw_transfer_id: flwTransferId,
        p_admin_note: `Auto-transfer failed: ${failMsg}`,
        p_auto_payout_error: failMsg,
      });
      return {
        autoStatus: 'refunded' as const,
        request: refunded || requestRow,
        message: `Bank transfer failed (${failMsg}). Your balance was refunded to your wallet.`,
      };
    }

    // NEW / PENDING -> Flutterwave accepted and is processing the transfer asynchronously!
    const { data: processing } = await adminClient.rpc('settle_wallet_withdrawal', {
      p_request_id: requestRow.id,
      p_status: 'processing',
      p_payout_reference: flwRef,
      p_flw_transfer_id: flwTransferId,
      p_admin_note: 'Dispatched automatically via Flutterwave',
    });
    return {
      autoStatus: 'processing' as const,
      request: processing || requestRow,
      message: 'Transfer dispatched automatically! Funds will land within 10 mins to 1 hr.',
    };
  }

  // Flutterwave API returned an error
  const errorMsg = String(
    flwData?.message ||
      flwData?.data?.complete_message ||
      `Flutterwave transfer error (${flwRes.status})`
  );

  // If the bank details themselves are invalid, refund immediately so the student can retry cleanly
  if (isInvalidAccountError(errorMsg)) {
    const { data: refunded } = await adminClient.rpc('settle_wallet_withdrawal', {
      p_request_id: requestRow.id,
      p_status: 'rejected',
      p_admin_note: `Invalid bank details: ${errorMsg}`,
      p_auto_payout_error: errorMsg,
    });
    return {
      autoStatus: 'refunded' as const,
      request: refunded || requestRow,
      message: `Could not transfer to that bank account (${errorMsg}). Your wallet has been refunded.`,
    };
  }

  // Otherwise (e.g. merchant payout balance low, IP whitelist not yet enabled, temporary bank downtime),
  // keep safely queued as 'pending' with error note so Admin can retry or fulfill manually without losing funds.
  const { data: queued } = await adminClient.rpc('settle_wallet_withdrawal', {
    p_request_id: requestRow.id,
    p_status: 'pending',
    p_auto_payout_error: errorMsg,
  });
  return {
    autoStatus: 'queued_for_admin' as const,
    request: queued || requestRow,
    error: errorMsg,
    message: 'Withdrawal request submitted! Your transfer is queued and will land within 10 mins to 1 hr.',
  };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication required' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const flutterwaveSecretKey = Deno.env.get('FLUTTERWAVE_SECRET_KEY')?.trim();

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid session' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const body = await req.json();
    const mode = body.mode || 'create';

    // Helper to verify admin privileges for retry/sync actions
    const checkIsAdmin = async () => {
      if ((user.email || '').toLowerCase() === 'williamsbenjaminacc@gmail.com') return true;
      const { data: roles } = await adminClient
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .in('role', ['admin', 'superadmin']);
      return Array.isArray(roles) && roles.length > 0;
    };

    // MODE 0: Admin fetches live Flutterwave NGN Available & Ledger Balance
    if (mode === 'balance') {
      const isAdmin = await checkIsAdmin();
      if (!isAdmin) {
        return new Response(JSON.stringify({ success: false, error: 'Admin access required' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!flutterwaveSecretKey) {
        return new Response(JSON.stringify({ success: false, error: 'FLUTTERWAVE_SECRET_KEY missing' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const balRes = await fetch('https://api.flutterwave.com/v3/balances/NGN', {
        headers: { Authorization: `Bearer ${flutterwaveSecretKey}` },
      });
      const balData = await balRes.json().catch(() => ({}));

      if (balRes.ok && balData?.status === 'success' && balData?.data) {
        return new Response(
          JSON.stringify({
            success: true,
            currency: balData.data.currency || 'NGN',
            availableBalance: Number(balData.data.available_balance || 0),
            ledgerBalance: Number(balData.data.ledger_balance || 0),
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ success: false, error: balData?.message || 'Could not fetch Flutterwave balance' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // MODE 1: Sync an existing Flutterwave transfer's live status
    if (mode === 'sync') {
      const requestId = String(body.requestId || '');
      if (!requestId) {
        return new Response(JSON.stringify({ success: false, error: 'requestId required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: reqRow } = await adminClient
        .from('prize_withdrawal_requests')
        .select('*')
        .eq('id', requestId)
        .maybeSingle();

      if (!reqRow) {
        return new Response(JSON.stringify({ success: false, error: 'Withdrawal request not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const isAdmin = await checkIsAdmin();
      if (reqRow.user_id !== user.id && !isAdmin) {
        return new Response(JSON.stringify({ success: false, error: 'Forbidden' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!flutterwaveSecretKey || !reqRow.flw_transfer_id) {
        return new Response(
          JSON.stringify({ success: true, request: reqRow, message: 'No Flutterwave transfer ID to sync yet' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const flwCheck = await fetch(
        `https://api.flutterwave.com/v3/transfers/${encodeURIComponent(reqRow.flw_transfer_id)}`,
        { headers: { Authorization: `Bearer ${flutterwaveSecretKey}` } }
      );
      const flwCheckData = await flwCheck.json().catch(() => ({}));
      const liveStatus = String(flwCheckData?.data?.status || '').toUpperCase();

      if (liveStatus === 'SUCCESSFUL') {
        const { data: settled } = await adminClient.rpc('settle_wallet_withdrawal', {
          p_request_id: reqRow.id,
          p_status: 'paid',
          p_payout_reference: flwCheckData?.data?.reference || reqRow.payout_reference,
          p_flw_transfer_id: reqRow.flw_transfer_id,
          p_admin_note: 'Confirmed paid by Flutterwave',
        });
        return new Response(
          JSON.stringify({ success: true, autoStatus: 'paid', request: settled || reqRow }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (liveStatus === 'FAILED') {
        const reason = String(flwCheckData?.data?.complete_message || 'Transfer failed at bank');
        if (isMerchantFundingError(reason)) {
          const { data: queued } = await adminClient.rpc('settle_wallet_withdrawal', {
            p_request_id: reqRow.id,
            p_status: 'pending',
            p_flw_transfer_id: reqRow.flw_transfer_id,
            p_admin_note: 'Queued for payout — top up Flutterwave Available Balance or pay manually',
            p_auto_payout_error: reason,
          });
          return new Response(
            JSON.stringify({ success: true, autoStatus: 'queued_for_admin', request: queued || reqRow, error: reason }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        const { data: refunded } = await adminClient.rpc('settle_wallet_withdrawal', {
          p_request_id: reqRow.id,
          p_status: 'rejected',
          p_flw_transfer_id: reqRow.flw_transfer_id,
          p_admin_note: `Bank transfer failed: ${reason}`,
          p_auto_payout_error: reason,
        });
        return new Response(
          JSON.stringify({ success: true, autoStatus: 'refunded', request: refunded || reqRow }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          autoStatus: 'processing',
          flwStatus: liveStatus || 'PENDING',
          request: reqRow,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // MODE 2: Admin retries automatic Flutterwave payout for a pending request
    if (mode === 'retry') {
      const isAdmin = await checkIsAdmin();
      if (!isAdmin) {
        return new Response(JSON.stringify({ success: false, error: 'Admin access required' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const requestId = String(body.requestId || '');
      const { data: reqRow } = await adminClient
        .from('prize_withdrawal_requests')
        .select('*')
        .eq('id', requestId)
        .maybeSingle();

      if (!reqRow) {
        return new Response(JSON.stringify({ success: false, error: 'Withdrawal request not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (reqRow.status !== 'pending') {
        return new Response(
          JSON.stringify({ success: false, error: `Request is already ${reqRow.status}` }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      if (!flutterwaveSecretKey) {
        return new Response(
          JSON.stringify({ success: false, error: 'FLUTTERWAVE_SECRET_KEY is not configured' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const bankCode = await resolveFlutterwaveBankCode(
        reqRow.bank_name,
        body.bankCode || reqRow.bank_code,
        flutterwaveSecretKey
      );
      if (!bankCode) {
        return new Response(
          JSON.stringify({ success: false, error: `Unknown Flutterwave bank code for "${reqRow.bank_name}"` }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (bankCode !== reqRow.bank_code) {
        await adminClient
          .from('prize_withdrawal_requests')
          .update({ bank_code: bankCode })
          .eq('id', reqRow.id);
      }

      const result = await executeFlutterwaveTransfer({
        adminClient,
        flutterwaveSecretKey,
        supabaseUrl,
        requestRow: reqRow,
        bankCode,
        isRetry: true,
      });

      return new Response(JSON.stringify({ success: true, ...result }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // MODE 3 (DEFAULT): Student requests withdrawal -> debit wallet atomically -> auto-dispatch Flutterwave transfer!
    const amountNgn = Math.floor(Number(body.amountNgn || 0));
    const bankName = String(body.bankName || '').trim();
    const bankCode = await resolveFlutterwaveBankCode(
      bankName,
      body.bankCode,
      flutterwaveSecretKey
    );
    const accountNumber = String(body.accountNumber || '').replace(/\D/g, '');
    const accountName = String(body.accountName || '').trim();
    const userEmail = String(body.userEmail || user.email || '').trim();
    const userName = String(
      body.userName ||
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        userEmail.split('@')[0] ||
        'Student'
    ).trim();

    if (amountNgn < 100) {
      return new Response(
        JSON.stringify({ success: false, error: 'Minimum withdrawal amount is ₦100' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Step 1: Atomically lock & debit student's wallet via user-scoped RPC
    const { data: createdReq, error: rpcErr } = await userClient.rpc('request_wallet_withdrawal', {
      p_amount_ngn: amountNgn,
      p_bank_name: bankName,
      p_account_number: accountNumber,
      p_account_name: accountName,
      p_user_email: userEmail,
      p_user_name: userName,
    });

    if (rpcErr || !createdReq) {
      return new Response(
        JSON.stringify({
          success: false,
          error: rpcErr?.message || 'Could not create withdrawal request',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Save bank_code on the request for audit & retries
    if (bankCode) {
      await adminClient
        .from('prize_withdrawal_requests')
        .update({ bank_code: bankCode })
        .eq('id', createdReq.id);
    }

    // Step 2: Automatically trigger Flutterwave bank transfer if secret key & bank code are available
    if (flutterwaveSecretKey && bankCode) {
      const transferResult = await executeFlutterwaveTransfer({
        adminClient,
        flutterwaveSecretKey,
        supabaseUrl,
        requestRow: { ...createdReq, bank_code: bankCode },
        bankCode,
      });

      // Notify admin if queued for manual attention
      if (transferResult.autoStatus === 'queued_for_admin') {
        await sendAdminAlertEmail(supabaseUrl, supabaseAnonKey, {
          requestId: createdReq.id,
          amountNgn: createdReq.amount_ngn,
          bankName: createdReq.bank_name,
          accountNumber: createdReq.account_number,
          accountName: createdReq.account_name,
          userEmail: createdReq.user_email,
          userName: createdReq.user_name,
        });
      }

      return new Response(
        JSON.stringify({
          success: transferResult.autoStatus !== 'refunded',
          ...transferResult,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fallback when bank code wasn't matched: keep pending & notify admin
    await sendAdminAlertEmail(supabaseUrl, supabaseAnonKey, {
      requestId: createdReq.id,
      amountNgn: createdReq.amount_ngn,
      bankName: createdReq.bank_name,
      accountNumber: createdReq.account_number,
      accountName: createdReq.account_name,
      userEmail: createdReq.user_email,
      userName: createdReq.user_name,
    });

    return new Response(
      JSON.stringify({
        success: true,
        autoStatus: 'queued_for_admin',
        request: createdReq,
        message: 'Withdrawal request submitted! Your transfer will land within 10 mins to 1 hr.',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in process-wallet-withdrawal:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Withdrawal processing error',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
