import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function resolveFrontendUrl(explicitUrl: string | undefined, req: Request): string {
  const candidates = [
    explicitUrl,
    Deno.env.get('FRONTEND_URL'),
    req.headers.get('origin') || undefined,
    req.headers.get('referer') || undefined,
    'https://venobot.online',
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'com.ng.venobot.app:') {
        return `${parsed.protocol}//${parsed.host || 'app'}`;
      }
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed URL candidate
    }
  }
  return 'https://venobot.online';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { paymentId, amount, currency, featureType, userEmail, userName, frontendUrl } = body;

    if (!paymentId || !userEmail || !featureType) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Missing required payment fields (paymentId, userEmail, featureType)',
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const flutterwaveSecretKey = Deno.env.get('FLUTTERWAVE_SECRET_KEY')?.trim();
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!flutterwaveSecretKey) {
      throw new Error('Flutterwave secret key not configured');
    }
    if (!supabaseUrl) {
      throw new Error('SUPABASE_URL not configured');
    }

    const resolvedFrontendUrl = resolveFrontendUrl(frontendUrl, req);
    const txRef = `veno_${paymentId}_${Date.now()}`;

    let authoritativeAmount = Number(amount);
    let authoritativeCurrency = currency || 'NGN';
    let resolvedFeatureType = featureType;

    // Verify authoritative amount and currency from user_payments if service key is available
    if (supabaseServiceKey) {
      const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
      const { data: paymentRow, error: lookupError } = await supabaseAdmin
        .from('user_payments')
        .select('id, amount, currency, payment_type, status')
        .eq('id', paymentId)
        .maybeSingle();

      if (lookupError || !paymentRow) {
        return new Response(JSON.stringify({
          success: false,
          error: 'Payment session record not found',
        }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (paymentRow.status === 'completed') {
        return new Response(JSON.stringify({
          success: false,
          error: 'This payment has already been completed',
        }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      authoritativeAmount = Number(paymentRow.amount) / 100;
      authoritativeCurrency = paymentRow.currency || authoritativeCurrency;
      resolvedFeatureType = paymentRow.payment_type || resolvedFeatureType;

      // Persist tx_ref in stripe_session_id so callback can always look it up
      await supabaseAdmin
        .from('user_payments')
        .update({ stripe_session_id: txRef })
        .eq('id', paymentId);
    }

    if (!authoritativeAmount || Number.isNaN(authoritativeAmount) || authoritativeAmount <= 0) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Invalid payment amount',
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callbackUrl = new URL(`${supabaseUrl}/functions/v1/flutterwave-callback`);
    callbackUrl.searchParams.set('payment_id', paymentId);
    callbackUrl.searchParams.set('feature_type', resolvedFeatureType);
    callbackUrl.searchParams.set('frontend_url', resolvedFrontendUrl);

    const getFeatureTitle = (type: string) => {
      switch (type) {
        case 'manual_test':
          return 'Manual Test Creation';
        case 'voice_tutor':
          return 'AI Voice Tutor Premium';
        case 'ai_test':
        default:
          return 'AI Test Creation';
      }
    };

    const cleanEmail = String(userEmail).trim();
    const cleanName = String(userName || cleanEmail.split('@')[0] || 'Veno Student').trim();
    const cleanCurrency = String(authoritativeCurrency || 'NGN').trim().toUpperCase();
    const cleanAmount = Number(authoritativeAmount.toFixed(2));
    const isPublicHttpsFrontend =
      resolvedFrontendUrl.startsWith('https://') && !resolvedFrontendUrl.includes('localhost');

    const payload = {
      tx_ref: txRef,
      amount: cleanAmount,
      currency: cleanCurrency,
      redirect_url: callbackUrl.toString(),
      payment_options: cleanCurrency === 'NGN' ? 'card,banktransfer,ussd' : 'card,mobilemoney,banktransfer',
      customer: {
        email: cleanEmail,
        name: cleanName,
      },
      customizations: {
        title: `Veno CBT - ${getFeatureTitle(resolvedFeatureType)}`,
        description: `Monthly subscription for ${getFeatureTitle(resolvedFeatureType)}`,
        ...(isPublicHttpsFrontend ? { logo: `${resolvedFrontendUrl}/veno-logo.png` } : {}),
      },
      meta: {
        payment_id: paymentId,
        feature_type: resolvedFeatureType,
        frontend_url: resolvedFrontendUrl,
      },
    };

    console.log('Initiating Flutterwave payment:', {
      txRef,
      amount: cleanAmount,
      currency: cleanCurrency,
      hasEmail: Boolean(cleanEmail),
      redirectUrl: callbackUrl.toString(),
    });

    const response = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${flutterwaveSecretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    if (response.ok && data.status === 'success' && data.data?.link) {
      return new Response(JSON.stringify({
        success: true,
        link: data.data.link,
        txRef,
        paymentId,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.error('Flutterwave payment initiation failed:', JSON.stringify(data));
    const detail =
      data?.data?.message ||
      (Array.isArray(data?.errors) ? data.errors.map((e: { message?: string }) => e.message).filter(Boolean).join(', ') : '') ||
      data?.message ||
      'Failed to initiate payment with Flutterwave';

    return new Response(JSON.stringify({
      success: false,
      error: detail,
      flutterwaveStatus: data?.status || response.status,
    }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error in flutterwave-payment function:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown payment error',
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
