import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface BankItem {
  code: string;
  name: string;
}

const FALLBACK_NG_BANKS: BankItem[] = [
  { code: '999992', name: 'OPay Digital Services (OPay)' },
  { code: '999991', name: 'PalmPay' },
  { code: '50211', name: 'Kuda Bank' },
  { code: '50515', name: 'Moniepoint MFB' },
  { code: '058', name: 'GTBank (Guaranty Trust Bank)' },
  { code: '044', name: 'Access Bank' },
  { code: '057', name: 'Zenith Bank' },
  { code: '011', name: 'First Bank of Nigeria' },
  { code: '033', name: 'UBA (United Bank for Africa)' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '214', name: 'FCMB (First City Monument Bank)' },
  { code: '035', name: 'Wema Bank / ALAT' },
  { code: '232', name: 'Sterling Bank' },
  { code: '221', name: 'Stanbic IBTC Bank' },
  { code: '032', name: 'Union Bank of Nigeria' },
  { code: '076', name: 'Polaris Bank' },
  { code: '050', name: 'Ecobank Nigeria' },
  { code: '082', name: 'Keystone Bank' },
  { code: '101', name: 'Providus Bank' },
  { code: '215', name: 'Unity Bank' },
  { code: '301', name: 'Jaiz Bank' },
];

const POPULAR_PRIORITY = [
  'opay',
  'palmpay',
  'kuda',
  'moniepoint',
  'guaranty trust',
  'gtbank',
  'access bank',
  'zenith bank',
  'first bank',
  'united bank for africa',
  'uba',
  'fidelity bank',
  'wema bank',
  'fcmb',
  'sterling bank',
  'stanbic',
];

function bankRank(name: string): number {
  const lower = name.toLowerCase();
  const idx = POPULAR_PRIORITY.findIndex((kw) => lower.includes(kw));
  return idx === -1 ? 999 : idx;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action || 'banks';
    const flutterwaveSecretKey = Deno.env.get('FLUTTERWAVE_SECRET_KEY')?.trim();

    if (action === 'banks') {
      if (!flutterwaveSecretKey) {
        return new Response(JSON.stringify({ success: true, banks: FALLBACK_NG_BANKS }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      try {
        const res = await fetch('https://api.flutterwave.com/v3/banks/NG', {
          headers: { Authorization: `Bearer ${flutterwaveSecretKey}` },
        });
        const data = await res.json();

        if (res.ok && data.status === 'success' && Array.isArray(data.data) && data.data.length > 0) {
          const seen = new Set<string>();
          const banks: BankItem[] = [];
          for (const item of data.data) {
            const code = String(item.code || '').trim();
            const name = String(item.name || '').trim();
            if (!code || !name || seen.has(code)) continue;
            seen.add(code);
            banks.push({ code, name });
          }

          banks.sort((a, b) => {
            const ra = bankRank(a.name);
            const rb = bankRank(b.name);
            if (ra !== rb) return ra - rb;
            return a.name.localeCompare(b.name);
          });

          return new Response(JSON.stringify({ success: true, banks }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      } catch (err) {
        console.warn('Could not fetch live Flutterwave NG banks, using fallback:', err);
      }

      return new Response(JSON.stringify({ success: true, banks: FALLBACK_NG_BANKS }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'resolve') {
      const bankCode = String(body.bankCode || '').trim();
      const accountNumber = String(body.accountNumber || '').replace(/\D/g, '');

      if (!bankCode || accountNumber.length !== 10) {
        return new Response(
          JSON.stringify({ success: false, error: 'Valid bank code and 10-digit account number required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (!flutterwaveSecretKey) {
        return new Response(
          JSON.stringify({ success: false, error: 'Bank verification not configured' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const res = await fetch('https://api.flutterwave.com/v3/accounts/resolve', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${flutterwaveSecretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          account_number: accountNumber,
          account_bank: bankCode,
        }),
      });

      const data = await res.json();
      if (res.ok && data.status === 'success' && data.data?.account_name) {
        return new Response(
          JSON.stringify({
            success: true,
            accountName: String(data.data.account_name).trim(),
            accountNumber: String(data.data.account_number || accountNumber),
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: false,
          error: data?.message || 'Could not verify account name automatically',
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ success: false, error: 'Unknown action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error in resolve-bank-account:', error);
    return new Response(
      JSON.stringify({ success: false, error: error instanceof Error ? error.message : 'Error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
