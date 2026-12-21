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
    'https://www.venobot.com.ng',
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
      // Ignore malformed candidate
    }
  }
  return 'https://www.venobot.com.ng';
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

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const flutterwaveSecretKey = Deno.env.get('FLUTTERWAVE_SECRET_KEY')?.trim();

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      throw new Error('Supabase configuration missing');
    }
    if (!flutterwaveSecretKey) {
      throw new Error('Flutterwave secret key is not configured');
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid user session' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { amountNgn, frontendUrl } = await req.json();
    const numericAmount = Math.floor(Number(amountNgn || 0));

    if (!numericAmount || numericAmount < 200 || numericAmount > 5000000) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Deposit amount must be between ₦200 and ₦5,000,000',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const resolvedFrontendUrl = resolveFrontendUrl(frontendUrl, req);
    const txRef = `veno_wallet_${user.id.slice(0, 8)}_${Date.now()}`;

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);
    const { data: profile } = await adminClient
      .from('profiles')
      .select('display_name, email')
      .eq('id', user.id)
      .maybeSingle();

    const customerEmail = user.email || profile?.email || 'student@venobot.com.ng';
    const customerName =
      profile?.display_name ||
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      customerEmail.split('@')[0] ||
      'Veno Student';

    // Record pending transaction for auditability
    await adminClient.from('wallet_transactions').insert({
      user_id: user.id,
      tx_type: 'deposit',
      amount_ngn: numericAmount,
      direction: 'credit',
      status: 'pending',
      reference: txRef,
      description: 'Wallet top-up via Flutterwave (pending)',
      metadata: { expected_amount_ngn: numericAmount },
    });

    const callbackUrl = new URL(`${supabaseUrl}/functions/v1/flutterwave-callback`);
    callbackUrl.searchParams.set('purchase_type', 'wallet_deposit');
    callbackUrl.searchParams.set('user_id', user.id);
    callbackUrl.searchParams.set('amount', String(numericAmount));
    callbackUrl.searchParams.set('frontend_url', resolvedFrontendUrl);

    const isPublicHttpsFrontend =
      resolvedFrontendUrl.startsWith('https://') && !resolvedFrontendUrl.includes('localhost');

    const payload = {
      tx_ref: txRef,
      amount: numericAmount,
      currency: 'NGN',
      redirect_url: callbackUrl.toString(),
      payment_options: 'card,banktransfer,ussd',
      customer: {
        email: customerEmail,
        name: customerName,
      },
      customizations: {
        title: 'Veno Student Wallet Deposit',
        description: `Top up your Veno Cash Wallet with ₦${numericAmount.toLocaleString()}`,
        ...(isPublicHttpsFrontend ? { logo: `${resolvedFrontendUrl}/veno-logo.png` } : {}),
      },
      meta: {
        purchase_type: 'wallet_deposit',
        user_id: user.id,
        expected_amount_ngn: numericAmount,
        frontend_url: resolvedFrontendUrl,
      },
    };

    const flwRes = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${flutterwaveSecretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const flwData = await flwRes.json();
    if (flwRes.ok && flwData.status === 'success' && flwData.data?.link) {
      return new Response(
        JSON.stringify({
          success: true,
          link: flwData.data.link,
          txRef,
          amountNgn: numericAmount,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.error('Flutterwave wallet deposit init failed:', JSON.stringify(flwData));
    return new Response(
      JSON.stringify({
        success: false,
        error: flwData?.message || 'Could not initialize Flutterwave wallet deposit',
      }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in fund-student-wallet:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Wallet deposit failed',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
