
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

  if (!token) {
    console.error("MIKROTIK_ACTIVATION_TOKEN is not configured.");
    return false;
  }

  return request.headers.get("authorization") === `Bearer ${token}`;
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: HEADERS });
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return json({ error: "Unauthorized" }, 401);
  }

  try {
    const now = new Date();
    const nowISO = now.toISOString();
    const staleBefore = new Date(
      now.getTime() - 5 * 60 * 1000
    ).toISOString();

    // Find a payment that has been paid but not yet activated.
    // Expired packages must never be activated.
    const { data: pending, error: pendingError } = await supabaseAdmin
      .from("payments")
      .select(
        "id, checkout_request_id, mac_address, duration_minutes, expires_at"
      )
      .eq("status", "completed")
      .eq("payment_status", "paid")
      .eq("activation_status", "pending")
      .not("mac_address", "is", null)
      .gt("duration_minutes", 0)
      .gt("expires_at", nowISO)
      .order("created_at", { ascending: true })
      .limit(1);

    if (pendingError) throw pendingError;

    let candidate = pending?.[0] || null;
    let isPendingCandidate = Boolean(candidate);

    // Reclaim a processing payment if the previous router request
    // was abandoned for more than five minutes.
    if (!candidate) {
      const { data: stale, error: staleError } = await supabaseAdmin
        .from("payments")
        .select(
          "id, checkout_request_id, mac_address, duration_minutes, expires_at"
        )
        .eq("status", "completed")
        .eq("payment_status", "paid")
        .eq("activation_status", "processing")
        .lt("updated_at", staleBefore)
        .not("mac_address", "is", null)
        .gt("duration_minutes", 0)
        .gt("expires_at", nowISO)
        .order("created_at", { ascending: true })
        .limit(1);

      if (staleError) throw staleError;

      candidate = stale?.[0] || null;
      isPendingCandidate = false;
    }

    if (
      !candidate ||
      !String(candidate.mac_address || "").trim() ||
      !candidate.expires_at
    ) {
      return json({ found: false });
    }

    // Atomically claim the payment.
    // Recheck expiry so an expired payment cannot be claimed.
    let claimQuery = supabaseAdmin
      .from("payments")
      .update({
        activation_status: "processing",
        activation_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", candidate.id)
      .eq("status", "completed")
      .eq("payment_status", "paid")
      .gt("expires_at", new Date().toISOString());

    if (isPendingCandidate) {
      claimQuery = claimQuery.eq("activation_status", "pending");
    } else {
      claimQuery = claimQuery
        .eq("activation_status", "processing")
        .lt("updated_at", staleBefore);
    }

    const { data: claimed, error: claimError } = await claimQuery
      .select("id")
      .maybeSingle();

    if (claimError) throw claimError;

    if (!claimed) {
      return json({ found: false });
    }

    console.log(
      "[MIKROTIK ACTIVATION] Payment claimed:",
      candidate.checkout_request_id,
      "Expires:",
      candidate.expires_at
    );

    return json({
      found: true,
      payment: {
        checkoutRequestId: candidate.checkout_request_id,
        macAddress: candidate.mac_address,
        expiresAt: candidate.expires_at,
        durationMinutes: Number(candidate.duration_minutes),
      },
    });
  } catch (error) {
    console.error("[MIKROTIK ACTIVATION GET ERROR]", error);

    return json({ error: "Activation lookup failed" }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return json({ error: "Unauthorized" }, 401);
  }

  try {
    let body: any;

    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }

    const checkoutRequestId = String(
      body?.checkoutRequestId || ""
    ).trim();

    const result = String(body?.result || "")
      .trim()
      .toLowerCase();

    const message = String(body?.message || "")
      .trim()
      .slice(0, 255);

    if (
      !checkoutRequestId ||
      !["activated", "failed"].includes(result)
    ) {
      return json({ error: "Invalid acknowledgement" }, 400);
    }

    const update: Record<string, any> = {
      activation_status: result,
      activation_error:
        result === "failed"
          ? message || "Router activation failed"
          : null,
      updated_at: new Date().toISOString(),
    };

    if (result === "activated") {
      update.activated_at = new Date().toISOString();
    }

    const { data, error } = await supabaseAdmin
      .from("payments")
      .update(update)
      .eq("checkout_request_id", checkoutRequestId)
      .eq("activation_status", "processing")
      .eq("status", "completed")
      .eq("payment_status", "paid")
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return json(
        {
          error:
            "Payment not found, expired, or not awaiting acknowledgement",
        },
        409
      );
    }

    console.log(
      "[MIKROTIK ACTIVATION] Acknowledgement:",
      checkoutRequestId,
      result
    );

    return json({ success: true });
  } catch (error) {
    console.error(
      "[MIKROTIK ACTIVATION ACKNOWLEDGEMENT ERROR]",
      error
    );

    return json({ error: "Acknowledgement failed" }, 500);
  }
}
