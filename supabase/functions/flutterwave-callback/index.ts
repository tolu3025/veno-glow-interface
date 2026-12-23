import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, verif-hash',
};

function sanitizeFrontendUrl(candidate?: string | null): string {
  const fallback = Deno.env.get('FRONTEND_URL') || 'https://venobot.online';
  if (!candidate) return fallback.replace(/\/$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'com.ng.venobot.app:') {
      return `${parsed.protocol}//${parsed.host || 'app'}`;
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed URL
  }
  return fallback.replace(/\/$/, '');
}

function extractPaymentIdFromTxRef(txRef?: string | null): string | undefined {
  if (!txRef) return undefined;
  if (txRef.startsWith('veno_') && !txRef.startsWith('veno_tut_')) {
    const parts = txRef.split('_');
    if (parts[1]) return parts[1];
  }
  return undefined;
}

async function recordPaymentActivity(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  email: string | null,
  activity: { type: string; description: string; timestamp: string }
) {
  try {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('id, user_id, activities')
      .or(`user_id.eq.${userId},id.eq.${userId}`)
      .limit(1)
      .maybeSingle();

    if (profile) {
      const existing = Array.isArray(profile.activities) ? profile.activities : [];
      await supabase
        .from('user_profiles')
        .update({
          user_id: profile.user_id || userId,
          activities: [...existing, activity].slice(-200),
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);
    } else {
      await supabase.from('user_profiles').insert({
        id: userId,
        user_id: userId,
        email,
        points: 0,
        activities: [activity],
      });
    }
  } catch (err) {
    console.warn('Could not log payment activity to user_profiles:', err);
  }
}

serve(async (req) => {
  console.log('Flutterwave callback invoked:', { method: req.method, url: req.url });

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  let frontendUrl = sanitizeFrontendUrl(Deno.env.get('FRONTEND_URL'));

  try {
    let status: string | null = null;
    let txRef: string | null = null;
    let transactionId: string | null = null;
    let paymentId: string | null = null;
    let featureType: string | null = null;
    let purchaseType: string | null = null;
    let tutorialId: string | null = null;
    let purchaseId: string | null = null;
    let roomId: string | null = null;
    let roomCode: string | null = null;
    let walletUserId: string | null = null;
    let isWebhook = false;

    if (req.method === 'GET') {
      const url = new URL(req.url);
      status = url.searchParams.get('status');
      txRef = url.searchParams.get('tx_ref');
      transactionId = url.searchParams.get('transaction_id');
      paymentId = url.searchParams.get('payment_id') || extractPaymentIdFromTxRef(txRef) || null;
      featureType = url.searchParams.get('feature_type');
      purchaseType = url.searchParams.get('purchase_type');
      tutorialId = url.searchParams.get('tutorial_id');
      purchaseId = url.searchParams.get('purchase_id');
      roomId = url.searchParams.get('room_id');
      roomCode = url.searchParams.get('room_code');
      walletUserId = url.searchParams.get('user_id');
      frontendUrl = sanitizeFrontendUrl(url.searchParams.get('frontend_url'));

      console.log('Flutterwave redirect received (GET):', {
        status,
        txRef,
        transactionId,
        paymentId,
        featureType,
        purchaseType,
      });
    } else if (req.method === 'POST') {
      let body: Record<string, any>;
      try {
        body = await req.json();
      } catch {
        return new Response(
          JSON.stringify({ success: false, error: 'Invalid JSON request body' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (body.event === 'transfer.completed' && body.data) {
        const webhookSecretHash = Deno.env.get('FLUTTERWAVE_WEBHOOK_HASH')?.trim();
        const incomingHash = req.headers.get('verif-hash')?.trim();
        if (webhookSecretHash && incomingHash !== webhookSecretHash) {
          console.error('Invalid Flutterwave transfer webhook signature');
          return new Response(
            JSON.stringify({ success: false, error: 'Invalid webhook signature' }),
            { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const flwSecret = Deno.env.get('FLUTTERWAVE_SECRET_KEY')?.trim();
        const sbUrl = Deno.env.get('SUPABASE_URL');
        const sbKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        if (!flwSecret || !sbUrl || !sbKey) {
          return new Response(
            JSON.stringify({ success: false, error: 'Missing server configuration' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const transferId = body.data.id ? String(body.data.id) : null;
        const transferRef = body.data.reference ? String(body.data.reference) : null;
        const adminSb = createClient(sbUrl, sbKey);

        // Verify live transfer status directly with Flutterwave API to prevent webhook spoofing
        let verifiedStatus = String(body.data.status || '').toUpperCase();
        let completeMessage = String(body.data.complete_message || '');
        if (transferId) {
          const checkRes = await fetch(
            `https://api.flutterwave.com/v3/transfers/${encodeURIComponent(transferId)}`,
            { headers: { Authorization: `Bearer ${flwSecret}` } }
          );
          const checkJson = await checkRes.json().catch(() => ({}));
          if (checkRes.ok && checkJson?.data?.status) {
            verifiedStatus = String(checkJson.data.status).toUpperCase();
            completeMessage = String(checkJson.data.complete_message || completeMessage);
          }
        }

        // Locate matching withdrawal request
        let withdrawalRow: any = null;
        if (transferId) {
          const { data } = await adminSb
            .from('prize_withdrawal_requests')
            .select('id, status')
            .eq('flw_transfer_id', transferId)
            .maybeSingle();
          withdrawalRow = data;
        }
        if (!withdrawalRow && transferRef) {
          const { data } = await adminSb
            .from('prize_withdrawal_requests')
            .select('id, status')
            .eq('payout_reference', transferRef)
            .maybeSingle();
          withdrawalRow = data;
        }
        if (!withdrawalRow && transferRef?.startsWith('veno_wd_')) {
          const possibleUuid = transferRef.slice('veno_wd_'.length).split('_')[0];
          if (possibleUuid && possibleUuid.length >= 32) {
            const { data } = await adminSb
              .from('prize_withdrawal_requests')
              .select('id, status')
              .eq('id', possibleUuid)
              .maybeSingle();
            withdrawalRow = data;
          }
        }

        if (withdrawalRow) {
          if (verifiedStatus === 'SUCCESSFUL') {
            await adminSb.rpc('settle_wallet_withdrawal', {
              p_request_id: withdrawalRow.id,
              p_status: 'paid',
              p_payout_reference: transferRef,
              p_flw_transfer_id: transferId,
              p_admin_note: 'Paid automatically via Flutterwave',
            });
          } else if (verifiedStatus === 'FAILED') {
            const failLower = (completeMessage || '').toLowerCase();
            const isMerchantLowBalance =
              failLower.includes('insufficient funds') ||
              failLower.includes('customer wallet') ||
              failLower.includes('merchant') ||
              failLower.includes('not enabled');

            if (isMerchantLowBalance) {
              // Merchant Flutterwave Available Payout Wallet needs funding — keep queued for admin instead of bouncing student!
              await adminSb.rpc('settle_wallet_withdrawal', {
                p_request_id: withdrawalRow.id,
                p_status: 'pending',
                p_payout_reference: transferRef,
                p_flw_transfer_id: transferId,
                p_admin_note: 'Queued for payout — top up Flutterwave Available Balance or pay manually',
                p_auto_payout_error: completeMessage || 'Insufficient funds in Flutterwave Available Payout Balance',
              });

              // Alert admin via Brevo email
              const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
              if (anonKey) {
                const { data: fullReq } = await adminSb
                  .from('prize_withdrawal_requests')
                  .select('id, amount_ngn, bank_name, account_number, account_name, user_email, user_name')
                  .eq('id', withdrawalRow.id)
                  .maybeSingle();
                if (fullReq) {
                  await fetch(`${sbUrl}/functions/v1/notify-withdrawal-request`, {
                    method: 'POST',
                    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      requestId: fullReq.id,
                      amountNgn: fullReq.amount_ngn,
                      bankName: fullReq.bank_name,
                      accountNumber: fullReq.account_number,
                      accountName: fullReq.account_name,
                      userEmail: fullReq.user_email,
                      userName: `${fullReq.user_name || 'Student'} [FLW Payout Balance Low]`,
                    }),
                  }).catch(() => {});
                }
              }
            } else {
              // Actual bank/account failure — reject & refund student's wallet automatically
              await adminSb.rpc('settle_wallet_withdrawal', {
                p_request_id: withdrawalRow.id,
                p_status: 'rejected',
                p_payout_reference: transferRef,
                p_flw_transfer_id: transferId,
                p_admin_note: `Bank transfer failed: ${completeMessage || 'Rejected by bank'}`,
                p_auto_payout_error: completeMessage || 'Rejected by bank',
              });
            }
          }
        }

        return new Response(
          JSON.stringify({
            success: true,
            event: 'transfer.completed',
            verifiedStatus,
            matchedRequestId: withdrawalRow?.id || null,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (body.event === 'charge.completed' && body.data) {
        isWebhook = true;
        const webhookSecretHash = Deno.env.get('FLUTTERWAVE_WEBHOOK_HASH')?.trim();
        const incomingHash = req.headers.get('verif-hash')?.trim();
        if (webhookSecretHash && incomingHash !== webhookSecretHash) {
          console.error('Invalid Flutterwave webhook signature');
          return new Response(
            JSON.stringify({ success: false, error: 'Invalid webhook signature' }),
            { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        status = body.data.status || null;
        transactionId = body.data.id ? String(body.data.id) : null;
        txRef = body.data.tx_ref || null;
        paymentId = body.data.meta?.payment_id || extractPaymentIdFromTxRef(txRef) || null;
        featureType = body.data.meta?.feature_type || null;
        purchaseType = body.data.meta?.purchase_type || null;
        tutorialId = body.data.meta?.tutorial_id || null;
        purchaseId = body.data.meta?.purchase_id || null;
        roomId = body.data.meta?.room_id || null;
        roomCode = body.data.meta?.room_code || null;
        walletUserId = body.data.meta?.user_id || null;
        frontendUrl = sanitizeFrontendUrl(body.data.meta?.frontend_url);
      } else {
        // Manual verification call from frontend
        status = body.status || null;
        transactionId = body.transaction_id ? String(body.transaction_id) : null;
        txRef = body.tx_ref || null;
        paymentId = body.payment_id || extractPaymentIdFromTxRef(txRef) || null;
        featureType = body.feature_type || null;
        purchaseType = body.purchase_type || null;
        tutorialId = body.tutorial_id || null;
        purchaseId = body.purchase_id || null;
        roomId = body.room_id || null;
        roomCode = body.room_code || null;
        walletUserId = body.user_id || null;
        if (body.frontend_url) {
          frontendUrl = sanitizeFrontendUrl(body.frontend_url);
        }
      }
    }

    const flutterwaveSecretKey = Deno.env.get('FLUTTERWAVE_SECRET_KEY')?.trim();
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!flutterwaveSecretKey || !supabaseUrl || !supabaseKey) {
      console.error('Missing required environment variables');
      if (req.method === 'GET') {
        return new Response(null, {
          status: 302,
          headers: { ...corsHeaders, 'Location': `${frontendUrl}/payment/failed?error=config` },
        });
      }
      return new Response(
        JSON.stringify({ success: false, error: 'Configuration error - missing required secrets' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Resolve payment record if paymentId wasn't in URL/body
    if (!paymentId && txRef && purchaseType !== 'tutorial') {
      const { data: foundByRef } = await supabase
        .from('user_payments')
        .select('id, payment_type')
        .eq('stripe_session_id', txRef)
        .maybeSingle();

      if (foundByRef) {
        paymentId = foundByRef.id;
        featureType = featureType || foundByRef.payment_type;
      }
    }

    const buildFailedUrl = (reason?: string) => {
      const failedUrl = new URL(`${frontendUrl}/payment/failed`);
      if (transactionId) failedUrl.searchParams.set('transaction_id', transactionId);
      if (txRef) failedUrl.searchParams.set('tx_ref', txRef);
      if (paymentId) failedUrl.searchParams.set('payment_id', paymentId);
      if (featureType) failedUrl.searchParams.set('feature_type', featureType);
      if (status) failedUrl.searchParams.set('status', status);
      if (reason) failedUrl.searchParams.set('error', reason);
      return failedUrl.toString();
    };

    // Handle explicitly cancelled or failed payments
    if (status === 'cancelled' || status === 'failed') {
      if (paymentId) {
        await supabase
          .from('user_payments')
          .update({ status: 'failed' })
          .eq('id', paymentId)
          .neq('status', 'completed');
      }

      if (req.method === 'GET') {
        return new Response(null, {
          status: 302,
          headers: { ...corsHeaders, 'Location': buildFailedUrl(status) },
        });
      }

      return new Response(
        JSON.stringify({ success: false, status }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Verify with Flutterwave using transaction_id or tx_ref
    let verifyEndpoint: string | null = null;
    if (transactionId) {
      verifyEndpoint = `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`;
    } else if (txRef) {
      verifyEndpoint = `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`;
    }

    if (!verifyEndpoint) {
      if (req.method === 'GET') {
        return new Response(null, {
          status: 302,
          headers: { ...corsHeaders, 'Location': buildFailedUrl('missing_reference') },
        });
      }
      return new Response(
        JSON.stringify({ success: false, error: 'Missing transaction_id or tx_ref' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const verifyResponse = await fetch(verifyEndpoint, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${flutterwaveSecretKey}`,
        'Content-Type': 'application/json',
      },
    });

    const verifyData = await verifyResponse.json();
    console.log('Flutterwave verification response:', {
      httpStatus: verifyResponse.status,
      apiStatus: verifyData?.status,
      txStatus: verifyData?.data?.status,
      txRef: verifyData?.data?.tx_ref,
    });

    if (verifyResponse.ok && verifyData.status === 'success' && verifyData.data?.status === 'successful') {
      const verifiedTx = verifyData.data;
      const verifiedTxId = String(verifiedTx.id || transactionId || '');
      const verifiedTxRef = verifiedTx.tx_ref || txRef;
      const meta = verifiedTx.meta || {};

      if (meta.frontend_url && !isWebhook) {
        frontendUrl = sanitizeFrontendUrl(meta.frontend_url);
      }

      const resolvedPurchaseType =
        meta.purchase_type ||
        purchaseType ||
        (verifiedTxRef?.startsWith('veno_prize_')
          ? 'prize_room'
          : verifiedTxRef?.startsWith('veno_wallet_')
            ? 'wallet_deposit'
            : null);
      const resolvedTutorialId = meta.tutorial_id || tutorialId;
      const resolvedPurchaseId = meta.purchase_id || purchaseId;
      const resolvedRoomId = meta.room_id || roomId;
      const resolvedRoomCode = meta.room_code || roomCode;
      const resolvedWalletUserId = meta.user_id || walletUserId;

      if (resolvedPurchaseType === 'wallet_deposit') {
        const paidAmount = Math.floor(Number(verifiedTx.amount || 0));
        const currencyOk = !verifiedTx.currency || String(verifiedTx.currency).toUpperCase() === 'NGN';

        if (!currencyOk || paidAmount <= 0 || !resolvedWalletUserId) {
          if (req.method === 'GET') {
            return new Response(null, {
              status: 302,
              headers: { ...corsHeaders, 'Location': buildFailedUrl('invalid_wallet_deposit') },
            });
          }
          return new Response(
            JSON.stringify({ success: false, error: 'Invalid wallet deposit details' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { error: creditErr } = await supabase.rpc('credit_student_wallet_deposit', {
          p_user_id: resolvedWalletUserId,
          p_amount_ngn: paidAmount,
          p_reference: verifiedTxRef,
          p_flw_tx_id: verifiedTxId,
        });

        if (creditErr) {
          console.error('Failed to credit student wallet:', creditErr);
          throw creditErr;
        }

        await recordPaymentActivity(
          supabase,
          resolvedWalletUserId,
          verifiedTx.customer?.email || null,
          {
            type: 'wallet_deposit',
            description: `Deposited ₦${paidAmount.toLocaleString()} into Veno Cash Wallet`,
            timestamp: new Date().toISOString(),
          }
        );

        if (req.method === 'GET') {
          const successUrl = new URL(`${frontendUrl}/payment/success`);
          successUrl.searchParams.set('type', 'wallet_deposit');
          successUrl.searchParams.set('amount', String(paidAmount));
          if (verifiedTxRef) successUrl.searchParams.set('tx_ref', verifiedTxRef);
          if (verifiedTxId) successUrl.searchParams.set('transaction_id', verifiedTxId);

          return new Response(null, {
            status: 302,
            headers: { ...corsHeaders, 'Location': successUrl.toString() },
          });
        }

        return new Response(
          JSON.stringify({
            success: true,
            status: 'successful',
            type: 'wallet_deposit',
            amount: paidAmount,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (resolvedPurchaseType === 'prize_room') {
        let prizeRoom: any = null;
        if (resolvedRoomId) {
          const { data } = await supabase
            .from('challenge_rooms')
            .select('id, room_code, title, host_id, prize_pool_ngn, prize_status')
            .eq('id', resolvedRoomId)
            .maybeSingle();
          prizeRoom = data;
        } else if (verifiedTxRef) {
          const { data } = await supabase
            .from('challenge_rooms')
            .select('id, room_code, title, host_id, prize_pool_ngn, prize_status')
            .eq('prize_payment_ref', verifiedTxRef)
            .maybeSingle();
          prizeRoom = data;
        }

        if (prizeRoom) {
          const expectedNgn = Number(prizeRoom.prize_pool_ngn || 0);
          const paidAmount = Number(verifiedTx.amount || 0);
          const currencyOk = !verifiedTx.currency || String(verifiedTx.currency).toUpperCase() === 'NGN';

          if (!currencyOk || paidAmount + 0.01 < expectedNgn) {
            if (req.method === 'GET') {
              return new Response(null, {
                status: 302,
                headers: { ...corsHeaders, 'Location': buildFailedUrl('amount_mismatch') },
              });
            }
            return new Response(
              JSON.stringify({ success: false, error: 'Prize deposit amount mismatch' }),
              { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }

          await supabase
            .from('challenge_rooms')
            .update({
              prize_status: 'funded',
              prize_transaction_id: verifiedTxId,
              prize_payment_ref: verifiedTxRef,
              prize_funded_at: new Date().toISOString(),
            })
            .eq('id', prizeRoom.id);

          if (prizeRoom.host_id) {
            await recordPaymentActivity(
              supabase,
              prizeRoom.host_id,
              verifiedTx.customer?.email || null,
              {
                type: 'prize_pool_deposit',
                description: `Funded Open House prize pool (₦${expectedNgn.toLocaleString()}) for room ${prizeRoom.room_code}`,
                timestamp: new Date().toISOString(),
              }
            );
          }
        }

        const finalRoomCode = prizeRoom?.room_code || resolvedRoomCode || '';
        const finalAmount = prizeRoom?.prize_pool_ngn || verifiedTx.amount || 0;

        if (req.method === 'GET') {
          const successUrl = new URL(`${frontendUrl}/payment/success`);
          successUrl.searchParams.set('type', 'prize_room');
          if (finalRoomCode) successUrl.searchParams.set('room_code', finalRoomCode);
          if (finalAmount) successUrl.searchParams.set('amount', String(finalAmount));
          if (verifiedTxRef) successUrl.searchParams.set('tx_ref', verifiedTxRef);
          if (verifiedTxId) successUrl.searchParams.set('transaction_id', verifiedTxId);

          return new Response(null, {
            status: 302,
            headers: { ...corsHeaders, 'Location': successUrl.toString() },
          });
        }

        return new Response(
          JSON.stringify({
            success: true,
            status: 'successful',
            type: 'prize_room',
            room_code: finalRoomCode,
            amount: finalAmount,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (resolvedPurchaseType === 'tutorial') {
        if (resolvedPurchaseId) {
          await supabase
            .from('user_purchases')
            .update({ status: 'completed', payment_reference: verifiedTxRef })
            .eq('id', resolvedPurchaseId);
        } else if (verifiedTxRef) {
          await supabase
            .from('user_purchases')
            .update({ status: 'completed' })
            .eq('payment_reference', verifiedTxRef);
        }

        const buyerUserId = meta.user_id;
        if (buyerUserId) {
          await recordPaymentActivity(
            supabase,
            buyerUserId,
            verifiedTx.customer?.email || null,
            {
              type: 'tutorial_purchase',
              description: `Purchased marketplace tutorial (${verifiedTx.currency || 'NGN'} ${verifiedTx.amount || ''})`.trim(),
              timestamp: new Date().toISOString(),
            }
          );
        }

        if (req.method === 'GET') {
          const successUrl = new URL(`${frontendUrl}/payment/success`);
          successUrl.searchParams.set('type', 'tutorial');
          if (resolvedTutorialId) successUrl.searchParams.set('tutorial_id', resolvedTutorialId);
          if (verifiedTxRef) successUrl.searchParams.set('tx_ref', verifiedTxRef);

          return new Response(null, {
            status: 302,
            headers: { ...corsHeaders, 'Location': successUrl.toString() },
          });
        }

        return new Response(
          JSON.stringify({ success: true, status: 'successful', type: 'tutorial' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Subscription feature payment
      let resolvedPaymentId = meta.payment_id || paymentId || extractPaymentIdFromTxRef(verifiedTxRef) || null;
      let resolvedFeatureType = meta.feature_type || featureType || null;

      // Look up payment record in DB
      let paymentRecord: any = null;
      if (resolvedPaymentId) {
        const { data } = await supabase
          .from('user_payments')
          .select('*')
          .eq('id', resolvedPaymentId)
          .maybeSingle();
        paymentRecord = data;
      } else if (verifiedTxRef) {
        const { data } = await supabase
          .from('user_payments')
          .select('*')
          .eq('stripe_session_id', verifiedTxRef)
          .maybeSingle();
        paymentRecord = data;
        resolvedPaymentId = data?.id || null;
      }

      if (paymentRecord) {
        resolvedFeatureType = resolvedFeatureType || paymentRecord.payment_type;

        // Verify amount and currency match expected payment (amount in DB is stored in kobo)
        const expectedMajorAmount = Number(paymentRecord.amount) / 100;
        const paidAmount = Number(verifiedTx.amount);
        const currencyMatches =
          !paymentRecord.currency ||
          !verifiedTx.currency ||
          paymentRecord.currency.toUpperCase() === String(verifiedTx.currency).toUpperCase();

        if (!currencyMatches || paidAmount + 0.01 < expectedMajorAmount) {
          console.error('Payment amount or currency mismatch:', {
            expectedMajorAmount,
            paidAmount,
            expectedCurrency: paymentRecord.currency,
            paidCurrency: verifiedTx.currency,
          });
          if (req.method === 'GET') {
            return new Response(null, {
              status: 302,
              headers: { ...corsHeaders, 'Location': buildFailedUrl('amount_mismatch') },
            });
          }
          return new Response(
            JSON.stringify({ success: false, error: 'Payment amount or currency mismatch' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Update payment status
        const { error: updatePayError } = await supabase
          .from('user_payments')
          .update({
            status: 'completed',
            completed_at: new Date().toISOString(),
            stripe_payment_intent_id: verifiedTxId,
            stripe_session_id: verifiedTxRef,
          })
          .eq('id', paymentRecord.id);

        if (updatePayError) {
          console.error('Failed to update user_payments:', updatePayError);
          throw updatePayError;
        }

        // Grant or extend feature access safely (check existing row first, then update or insert)
        if (paymentRecord.user_id && resolvedFeatureType) {
          const { data: existingAccess } = await supabase
            .from('user_feature_access')
            .select('id, expires_at')
            .eq('user_id', paymentRecord.user_id)
            .eq('feature_type', resolvedFeatureType)
            .maybeSingle();

          const now = new Date();
          const baseDate =
            existingAccess?.expires_at && new Date(existingAccess.expires_at) > now
              ? new Date(existingAccess.expires_at)
              : now;
          const expiryDate = new Date(baseDate);
          expiryDate.setMonth(expiryDate.getMonth() + 1);

          const accessPayload = {
            user_id: paymentRecord.user_id,
            feature_type: resolvedFeatureType,
            access_count: -1,
            unlimited_access: true,
            expires_at: expiryDate.toISOString(),
            updated_at: now.toISOString(),
          };

          const { error: accessError } = existingAccess?.id
            ? await supabase
                .from('user_feature_access')
                .update(accessPayload)
                .eq('id', existingAccess.id)
            : await supabase
                .from('user_feature_access')
                .insert(accessPayload);

          if (accessError) {
            console.error('Failed to grant user_feature_access:', accessError);
            throw accessError;
          }

          await recordPaymentActivity(
            supabase,
            paymentRecord.user_id,
            verifiedTx.customer?.email || null,
            {
              type: 'subscription_payment',
              description: `Activated ${resolvedFeatureType.replace('_', ' ')} subscription`,
              timestamp: now.toISOString(),
            }
          );
        }
      }

      if (req.method === 'GET') {
        const successUrl = new URL(`${frontendUrl}/payment/success`);
        if (resolvedPaymentId) successUrl.searchParams.set('payment_id', resolvedPaymentId);
        if (resolvedFeatureType) successUrl.searchParams.set('feature_type', resolvedFeatureType);
        if (verifiedTxId) successUrl.searchParams.set('transaction_id', verifiedTxId);

        return new Response(null, {
          status: 302,
          headers: { ...corsHeaders, 'Location': successUrl.toString() },
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          status: 'successful',
          payment_id: resolvedPaymentId,
          feature_type: resolvedFeatureType,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Verification failed or still pending
    console.log('Payment verification not successful:', verifyData);
    if (req.method === 'GET') {
      return new Response(null, {
        status: 302,
        headers: { ...corsHeaders, 'Location': buildFailedUrl('verification_pending') },
      });
    }

    return new Response(
      JSON.stringify({
        success: false,
        message: verifyData?.data?.processor_response || verifyData?.message || 'Payment verification not completed yet',
      }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in flutterwave-callback function:', error);
    const errorMsg = error instanceof Error ? error.message : 'Callback processing error';

    if (req.method === 'GET') {
      return new Response(null, {
        status: 302,
        headers: {
          ...corsHeaders,
          'Location': `${frontendUrl}/payment/failed?error=${encodeURIComponent(errorMsg)}`,
        },
      });
    }

    return new Response(
      JSON.stringify({ success: false, error: errorMsg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
