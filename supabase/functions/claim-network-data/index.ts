import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ALLOWED_NETWORKS = new Set(["MTN", "AIRTEL", "GLO", "9MOBILE"]);
const MIN_CLAIM_MB = 100;
const RATE_MB_PER_HOUR = 500;

function normalizePhoneNumber(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  // Nigerian local format (080..., 070..., 090..., 081..., 091...) -> +234 format check
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits;
  }
  if (digits.length === 13 && digits.startsWith("234")) {
    return `0${digits.slice(3)}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const authHeader = req.headers.get("Authorization");

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error("Supabase service configuration missing");
    }
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(
        JSON.stringify({ success: false, error: "Authentication required" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const jwt = authHeader.replace("Bearer ", "").trim();
    const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(jwt);

    if (userError || !userData?.user) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid user session" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const user = userData.user;
    const body = await req.json();
    const phoneNumber = normalizePhoneNumber(String(body.phoneNumber || ""));
    const networkProvider = String(body.networkProvider || "").toUpperCase().trim();
    const requestedMbRaw = Number(body.dataMb || 0);

    if (!phoneNumber) {
      return new Response(
        JSON.stringify({ success: false, error: "Enter a valid phone number (e.g. 08012345678)" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!ALLOWED_NETWORKS.has(networkProvider)) {
      return new Response(
        JSON.stringify({ success: false, error: "Select a valid network (MTN, AIRTEL, GLO, or 9MOBILE)" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Authoritatively calculate eligible offline reading & testing data balance (500 MB / hour)
    const { data: balanceRows, error: balanceError } = await supabaseAdmin.rpc(
      "calculate_offline_network_data",
      { p_user_id: user.id }
    );

    if (balanceError) {
      throw new Error(`Failed to verify study balance: ${balanceError.message}`);
    }

    const balance = Array.isArray(balanceRows) ? balanceRows[0] : balanceRows;
    const claimableMb = Number(balance?.claimable_mb || 0);
    const totalHours = Number(balance?.total_hours || 0);

    const claimMb = requestedMbRaw > 0 ? Math.floor(requestedMbRaw) : claimableMb;

    if (claimMb < MIN_CLAIM_MB) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `You need at least ${MIN_CLAIM_MB} MB (${Math.ceil((MIN_CLAIM_MB / RATE_MB_PER_HOUR) * 60)} mins of active reading/testing) to claim. Current claimable: ${claimableMb} MB.`,
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (claimMb > claimableMb) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `Requested ${claimMb} MB exceeds your claimable balance of ${claimableMb} MB.`,
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: claimRow, error: insertError } = await supabaseAdmin
      .from("network_data_claims")
      .insert({
        user_id: user.id,
        phone_number: phoneNumber,
        network_provider: networkProvider,
        data_mb: claimMb,
        hours_spent: totalHours,
        rate_mb_per_hour: RATE_MB_PER_HOUR,
        status: "pending",
      })
      .select("*")
      .single();

    if (insertError || !claimRow) {
      throw new Error(insertError?.message || "Failed to create claim record");
    }

    // Optional live mobile bills dispatch if explicitly enabled in Supabase secrets
    const enableLiveBills = Deno.env.get("ENABLE_FLUTTERWAVE_BILLS") === "true";
    const flutterwaveKey = Deno.env.get("FLUTTERWAVE_SECRET_KEY")?.trim();
    const flwBillTypeMap: Record<string, string> = {
      MTN: Deno.env.get("FLW_DATA_TYPE_MTN") || "",
      AIRTEL: Deno.env.get("FLW_DATA_TYPE_AIRTEL") || "",
      GLO: Deno.env.get("FLW_DATA_TYPE_GLO") || "",
      "9MOBILE": Deno.env.get("FLW_DATA_TYPE_9MOBILE") || "",
    };

    if (enableLiveBills && flutterwaveKey && flwBillTypeMap[networkProvider]) {
      try {
        const reference = `veno_data_${claimRow.id.slice(0, 8)}_${Date.now()}`;
        const billRes = await fetch("https://api.flutterwave.com/v3/bills", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${flutterwaveKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            country: "NG",
            customer: phoneNumber,
            amount: claimMb,
            recurrence: "ONCE",
            type: flwBillTypeMap[networkProvider],
            reference,
          }),
        });
        const billData = await billRes.json();

        if (billRes.ok && billData?.status === "success") {
          const { data: fulfilledRow } = await supabaseAdmin
            .from("network_data_claims")
            .update({
              status: "fulfilled",
              provider_reference: billData?.data?.flw_ref || reference,
              fulfilled_at: new Date().toISOString(),
            })
            .eq("id", claimRow.id)
            .select("*")
            .single();

          return new Response(
            JSON.stringify({
              success: true,
              claim: fulfilledRow || claimRow,
              message: `${claimMb} MB ${networkProvider} data dispatched to ${phoneNumber}!`,
            }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      } catch (billErr) {
        console.warn("Live bills API dispatch unavailable, keeping claim pending:", billErr);
      }
    }

    // Notify admin by email when a new pending data claim is submitted
    const brevoApiKey = Deno.env.get("BREVO_API_KEY")?.trim();
    const adminEmail = Deno.env.get("ADMIN_NOTIFICATION_EMAIL")?.trim() || "williamsbenjaminacc@gmail.com";
    const frontendBase = (Deno.env.get("FRONTEND_URL") || "https://venobot.online").replace(/\/$/, "");
    if (brevoApiKey && adminEmail) {
      try {
        await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "api-key": brevoApiKey,
          },
          body: JSON.stringify({
            sender: {
              name: "Veno Data Rewards",
              email: "notifications@veno.com",
            },
            to: [{ email: adminEmail }],
            subject: `New Data Request: ${claimMb} MB (${networkProvider}) - ${phoneNumber}`,
            htmlContent: `
              <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #165B33;">New Student Data Reward Request</h2>
                <p>A student has submitted a verified offline study data claim:</p>
                <table style="border-collapse: collapse; width: 100%; margin: 16px 0;">
                  <tr><td style="padding: 8px; border: 1px solid #e5e7eb;"><strong>Student</strong></td><td style="padding: 8px; border: 1px solid #e5e7eb;">${user.email || user.id}</td></tr>
                  <tr><td style="padding: 8px; border: 1px solid #e5e7eb;"><strong>Phone Number</strong></td><td style="padding: 8px; border: 1px solid #e5e7eb;">${phoneNumber}</td></tr>
                  <tr><td style="padding: 8px; border: 1px solid #e5e7eb;"><strong>Network</strong></td><td style="padding: 8px; border: 1px solid #e5e7eb;">${networkProvider}</td></tr>
                  <tr><td style="padding: 8px; border: 1px solid #e5e7eb;"><strong>Data Amount</strong></td><td style="padding: 8px; border: 1px solid #e5e7eb;"><strong>${claimMb} MB</strong></td></tr>
                  <tr><td style="padding: 8px; border: 1px solid #e5e7eb;"><strong>Verified Study Hours</strong></td><td style="padding: 8px; border: 1px solid #e5e7eb;">${totalHours} hrs</td></tr>
                </table>
                <p><a href="${frontendBase}/admin/data-requests" style="display: inline-block; background-color: #165B33; color: #ffffff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: 600;">Open Admin Data Requests</a></p>
              </div>
            `,
          }),
        });
      } catch (emailErr) {
        console.warn("Could not send admin data request email alert:", emailErr);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        claim: claimRow,
        message: `Claim submitted for ${claimMb} MB (${networkProvider}) to ${phoneNumber}. Status: Pending fulfillment.`,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("claim-network-data error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : "Failed to process network data claim",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
