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

    const { roomId, frontendUrl } = await req.json();
    if (!roomId) {
      return new Response(
        JSON.stringify({ success: false, error: 'roomId is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);
    const { data: room, error: roomError } = await adminClient
      .from('challenge_rooms')
      .select('id, room_code, title, subject, host_id, host_name, has_prize_pool, prize_pool_ngn, prize_status')
      .eq('id', roomId)
      .maybeSingle();

    if (roomError || !room) {
      return new Response(
        JSON.stringify({ success: false, error: 'Prize room not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (room.host_id !== user.id) {
      return new Response(
        JSON.stringify({ success: false, error: 'Only the room host can deposit the prize pool' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!room.has_prize_pool || Number(room.prize_pool_ngn) < 500) {
      return new Response(
        JSON.stringify({ success: false, error: 'Minimum Open House prize pool is ₦500' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (room.prize_status === 'funded' || room.prize_status === 'distributed') {
      return new Response(
        JSON.stringify({ success: false, error: 'This prize pool has already been funded' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const resolvedFrontendUrl = resolveFrontendUrl(frontendUrl, req);
    const txRef = `veno_prize_${room.id}_${Date.now()}`;

    await adminClient
      .from('challenge_rooms')
      .update({ prize_payment_ref: txRef })
      .eq('id', room.id);

    const callbackUrl = new URL(`${supabaseUrl}/functions/v1/flutterwave-callback`);
    callbackUrl.searchParams.set('purchase_type', 'prize_room');
    callbackUrl.searchParams.set('room_id', room.id);
    callbackUrl.searchParams.set('room_code', room.room_code);
    callbackUrl.searchParams.set('frontend_url', resolvedFrontendUrl);

    const isPublicHttpsFrontend =
      resolvedFrontendUrl.startsWith('https://') && !resolvedFrontendUrl.includes('localhost');

    const payload = {
      tx_ref: txRef,
      amount: Number(room.prize_pool_ngn),
      currency: 'NGN',
      redirect_url: callbackUrl.toString(),
      payment_options: 'card,banktransfer,ussd',
      customer: {
        email: user.email || 'host@venobot.com.ng',
        name: room.host_name || user.email?.split('@')[0] || 'Veno Host',
      },
      customizations: {
        title: `Veno Open House Prize - ${room.room_code}`,
        description: `Prize pool deposit (₦${Number(room.prize_pool_ngn).toLocaleString()}) for ${room.title}`,
        ...(isPublicHttpsFrontend ? { logo: `${resolvedFrontendUrl}/veno-logo.png` } : {}),
      },
      meta: {
        purchase_type: 'prize_room',
        room_id: room.id,
        room_code: room.room_code,
        host_id: user.id,
        frontend_url: resolvedFrontendUrl,
      },
    };

    const flwResponse = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${flutterwaveSecretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const flwData = await flwResponse.json();
    if (flwResponse.ok && flwData.status === 'success' && flwData.data?.link) {
      return new Response(
        JSON.stringify({
          success: true,
          link: flwData.data.link,
          txRef,
          roomId: room.id,
          roomCode: room.room_code,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.error('Flutterwave prize deposit initiation failed:', JSON.stringify(flwData));
    return new Response(
      JSON.stringify({
        success: false,
        error: flwData?.message || 'Could not initialize Flutterwave prize deposit',
      }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in fund-prize-room:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Prize deposit failed',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
