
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
  return NextResponse.json(data, { status, headers: HEADERS });
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return json({ error: "Unauthorized" }, 401);
  }

  try {
    const now = new Date().toISOString();

    // Find activated payments whose expiry time has passed.
    const { data: expiredPayments, error } = await supabaseAdmin
      .from("payments")
      .select("id, checkout_request_id, mac_address, expires_at")
      .eq("status", "completed")
      .eq("payment_status", "paid")
      .eq("activation_status", "activated")
      .not("mac_address", "is", null)
      .lte("expires_at", now)
      .order("expires_at", { ascending: true })
      .limit(100);

    if (error) throw error;

    // Do not disable a MAC that has another valid paid package.
    for (const payment of expiredPayments || []) {
      const mac = String(payment.mac_address || "").trim();

      if (!mac || !payment.checkout_request_id) continue;

      const { data: validPayment, error: validError } =
        await supabaseAdmin
          .from("payments")
          .select("id")
          .eq("status", "completed")
          .eq("payment_status", "paid")
          .eq("mac_address", mac)
          .in("activation_status", [
            "pending",
            "processing",
            "activated",
          ])
          .gt("expires_at", now)
          .limit(1)
          .maybeSingle();

      if (validError) throw validError;

      if (validPayment) continue;

      console.log(
        "[MIKROTIK EXPIRY] Expired payment found:",
        payment.checkout_request_id,
        mac
      );

      return json({
        found: true,
        payment: {
          checkoutRequestId: payment.checkout_request_id,
          macAddress: mac,
          expiresAt: payment.expires_at,
        },
      });
    }

    return json({ found: false });
  } catch (error) {
    console.error("[MIKROTIK EXPIRY GET ERROR]", error);
    return json({ error: "Expiry lookup failed" }, 500);
  }
}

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

    const now = new Date().toISOString();

    const { data, error } = await supabaseAdmin
      .from("payments")
      .update({
        activation_status: "expired",
        activation_error: null,
        updated_at: now,
      })
      .eq("checkout_request_id", checkoutRequestId)
      .eq("status", "completed")
      .eq("payment_status", "paid")
      .eq("activation_status", "activated")
      .lte("expires_at", now)
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return json(
        { error: "Payment not found or not eligible for expiry" },
        409
      );
    }

    console.log(
      "[MIKROTIK EXPIRY] Payment expired:",
      checkoutRequestId
    );

    return json({ success: true });
  } catch (error) {
    console.error("[MIKROTIK EXPIRY POST ERROR]", error);
    return json({ error: "Expiry acknowledgement failed" }, 500);
  }
}
