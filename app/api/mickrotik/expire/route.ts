
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

function authorized(request: NextRequest) {
  const token = process.env.MIKROTIK_ACTIVATION_TOKEN;

  return Boolean(
    token &&
    request.headers.get("authorization") === `Bearer ${token}`
  );
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: HEADERS,
  });
}

// Return paid accounts whose expiry has passed.
export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return json({ error: "Unauthorized" }, 401);
  }

  try {
    const now = new Date().toISOString();

    const { data, error } = await supabaseAdmin
      .from("payments")
      .select("checkout_request_id, mac_address, expires_at")
      .eq("status", "completed")
      .eq("payment_status", "paid")
      .eq("activation_status", "activated")
      .not("mac_address", "is", null)
      .not("expires_at", "is", null)
      .lte("expires_at", now)
      .order("expires_at", { ascending: true })
      .limit(100);

    if (error) throw error;

    return json({
      found: Boolean(data?.length),
      accounts: (data || []).map((payment) => ({
        checkoutRequestId: payment.checkout_request_id,
        macAddress: payment.mac_address,
        expiresAt: payment.expires_at,
      })),
    });
  } catch (error) {
    console.error("[MIKROTIK EXPIRY LOOKUP ERROR]", error);

    return json({ error: "Expiry lookup failed" }, 500);
  }
}

// Mark an expired account as processed after the router disables it.
export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return json({ error: "Unauthorized" }, 401);
  }

  try {
    const body = await request.json();

    const checkoutRequestId = String(
      body?.checkoutRequestId || ""
    ).trim();

    if (!checkoutRequestId) {
      return json({ error: "Missing checkoutRequestId" }, 400);
    }

    const { data, error } = await supabaseAdmin
      .from("payments")
      .update({
        activation_status: "expired",
        activation_error: "Package expired; HotSpot account disabled",
        updated_at: new Date().toISOString(),
      })
      .eq("checkout_request_id", checkoutRequestId)
      .eq("status", "completed")
      .eq("payment_status", "paid")
      .eq("activation_status", "activated")
      .not("expires_at", "is", null)
      .lte("expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return json({
        error: "Payment not found, not activated, or not yet expired",
      }, 409);
    }

    console.log(
      "[MIKROTIK EXPIRY] Account marked expired:",
      checkoutRequestId
    );

    return json({ success: true });
  } catch (error) {
    console.error("[MIKROTIK EXPIRY ACK ERROR]", error);

    return json({ error: "Expiry acknowledgement failed" }, 500);
  }
}
