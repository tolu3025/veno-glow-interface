import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ADMIN_EMAIL = 'williamsbenjaminacc@gmail.com';

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const {
      requestId,
      amountNgn,
      bankName,
      accountNumber,
      accountName,
      userEmail,
      userName,
    } = await req.json();

    const brevoApiKey = Deno.env.get('BREVO_API_KEY')?.trim();
    if (!brevoApiKey) {
      return new Response(
        JSON.stringify({ sent: false, reason: 'BREVO_API_KEY not configured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #165B33; margin-top: 0;">💰 New Open House Prize Withdrawal Request</h2>
        <p>A Veno Challenge winner has requested a cash prize payout:</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
          <tr><td style="padding: 8px; border-bottom: 1px solid #eee; color: #64748b;">Winner</td><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">${userName || 'Student'} (${userEmail || 'N/A'})</td></tr>
          <tr><td style="padding: 8px; border-bottom: 1px solid #eee; color: #64748b;">Amount</td><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold; color: #16a34a;">₦${Number(amountNgn || 0).toLocaleString()}</td></tr>
          <tr><td style="padding: 8px; border-bottom: 1px solid #eee; color: #64748b;">Bank</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${bankName || ''}</td></tr>
          <tr><td style="padding: 8px; border-bottom: 1px solid #eee; color: #64748b;">Account Number</td><td style="padding: 8px; border-bottom: 1px solid #eee; font-family: monospace; font-weight: bold;">${accountNumber || ''}</td></tr>
          <tr><td style="padding: 8px; border-bottom: 1px solid #eee; color: #64748b;">Account Name</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${accountName || ''}</td></tr>
          <tr><td style="padding: 8px; color: #64748b;">Request ID</td><td style="padding: 8px; font-family: monospace; font-size: 12px;">${requestId || ''}</td></tr>
        </table>
        <a href="https://www.venobot.com.ng/admin/withdrawals" style="display: inline-block; background: #165B33; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: bold;">
          Open Admin Withdrawal Requests →
        </a>
      </div>
    `;

    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'Veno Payouts', email: 'noreply@venobot.com.ng' },
        to: [{ email: ADMIN_EMAIL, name: 'Veno Admin' }],
        subject: `💰 Withdrawal Request: ₦${Number(amountNgn || 0).toLocaleString()} — ${accountName || userName || 'Winner'}`,
        htmlContent,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.warn('Brevo withdrawal alert failed:', res.status, errText);
      return new Response(
        JSON.stringify({ sent: false, error: errText }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ sent: true }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in notify-withdrawal-request:', error);
    return new Response(
      JSON.stringify({ sent: false, error: error instanceof Error ? error.message : 'Error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
