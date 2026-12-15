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
    'https://venobot.com.ng',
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
      // Ignore invalid URL
    }
  }
  return 'https://venobot.com.ng';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { tutorialId, title, price, buyerEmail, buyerName, quantity = 1, frontendUrl, userId } = body;

    if (!tutorialId || !buyerEmail) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Tutorial ID and buyer email are required',
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const flutterwaveSecretKey = Deno.env.get('FLUTTERWAVE_SECRET_KEY')?.trim();
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!flutterwaveSecretKey || !supabaseUrl) {
      throw new Error('Payment gateway secrets are not configured');
    }

    const resolvedFrontendUrl = resolveFrontendUrl(frontendUrl, req);
    const qty = Math.max(1, Number(quantity) || 1);
    let unitPrice = Number(price);
    let resolvedTitle = title || 'Tutorial Purchase';
    let purchaseId: string | null = null;
    const txRef = `veno_tut_${tutorialId.slice(0, 8)}_${Date.now()}`;

    if (supabaseServiceKey) {
      const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

      // Look up tutorial from DB if it exists (sample items may not be UUIDs in tutorials table)
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tutorialId);
      if (isUuid) {
        const { data: tutorialRow } = await supabaseAdmin
          .from('tutorials')
          .select('id, title, price')
          .eq('id', tutorialId)
          .maybeSingle();

        if (tutorialRow) {
          unitPrice = Number(tutorialRow.price);
          resolvedTitle = tutorialRow.title;
        }
      }

      if (userId && isUuid) {
        const { data: purchaseRow } = await supabaseAdmin
          .from('user_purchases')
          .insert({
            user_id: userId,
            tutorial_id: tutorialId,
            payment_reference: txRef,
            status: 'pending',
          })
          .select('id')
          .maybeSingle();

        purchaseId = purchaseRow?.id || null;
      }
    }

    const totalAmount = unitPrice * qty;
    if (!totalAmount || Number.isNaN(totalAmount) || totalAmount <= 0) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Invalid tutorial payment amount',
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callbackUrl = new URL(`${supabaseUrl}/functions/v1/flutterwave-callback`);
    callbackUrl.searchParams.set('purchase_type', 'tutorial');
    callbackUrl.searchParams.set('tutorial_id', tutorialId);
    if (purchaseId) callbackUrl.searchParams.set('purchase_id', purchaseId);
    callbackUrl.searchParams.set('frontend_url', resolvedFrontendUrl);

    const isPublicHttpsFrontend =
      resolvedFrontendUrl.startsWith('https://') && !resolvedFrontendUrl.includes('localhost');

    const payload = {
      tx_ref: txRef,
      amount: Number(totalAmount.toFixed(2)),
      currency: 'NGN',
      redirect_url: callbackUrl.toString(),
      payment_options: 'card,banktransfer,ussd',
      customer: {
        email: String(buyerEmail).trim(),
        name: String(buyerName || String(buyerEmail).split('@')[0] || 'Veno Student').trim(),
      },
      customizations: {
        title: `Veno Marketplace - ${resolvedTitle}`,
        description: `Purchase of ${resolvedTitle} (Qty: ${qty})`,
        ...(isPublicHttpsFrontend ? { logo: `${resolvedFrontendUrl}/veno-logo.png` } : {}),
      },
      meta: {
        purchase_type: 'tutorial',
        tutorial_id: tutorialId,
        purchase_id: purchaseId,
        user_id: userId || null,
        frontend_url: resolvedFrontendUrl,
      },
    };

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
        paymentLink: data.data.link,
        txRef,
        purchaseId,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.error('Flutterwave marketplace payment failed:', data);
    throw new Error(data.message || 'Failed to initiate marketplace payment');
  } catch (error) {
    console.error('Error in process-payment function:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : 'Payment processing failed',
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
