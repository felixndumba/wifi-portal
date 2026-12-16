import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

export async function GET(request: NextRequest) {
  const checkoutRequestId = request.nextUrl.searchParams.get("checkoutRequestId")?.trim();

  if (!checkoutRequestId) {
    return NextResponse.json({ success: false, error: "Missing checkoutRequestId." }, { status: 400, headers });
  }

  try {
    const { data: row, error } = await supabaseAdmin
      .from("payments")
      .select(`
        checkout_request_id,
        status,
        payment_status,
        activation_status,
        package_name,
        amount,
        mpesa_receipt,
        activation_error,
        activated_at
      `)
      .eq("checkout_request_id", checkoutRequestId)
      .maybeSingle();

    if (error) throw error;

    if (!row) {
      return NextResponse.json({
        success: false,
        status: "unknown",
        error: "Payment record not found.",
      }, { status: 404, headers });
    }

    const raw = String(row.payment_status || row.status || "pending").toLowerCase();
    let paymentStatus = raw;

    if (["completed", "success"].includes(raw)) paymentStatus = "paid";
    else if (raw === "expired") paymentStatus = "timeout";
    else if (["canceled", "cancelled"].includes(raw)) paymentStatus = "cancelled";
    else if (["error", "failed"].includes(raw)) paymentStatus = "failed";

    const activationStatus = String(row.activation_status || "pending").toLowerCase();

    return NextResponse.json({
      success: true,
      payment: {
        checkoutRequestId: row.checkout_request_id,
        status: paymentStatus,
        payment_status: paymentStatus,
        activation_status: activationStatus,
        activationStatus,
        packageName: row.package_name || null,
        package_name: row.package_name || null,
        amount: Number(row.amount || 0),
        receipt: row.mpesa_receipt || null,
        mpesa_receipt_number: row.mpesa_receipt || null,
        activationError: row.activation_error || null,
        activatedAt: row.activated_at || null,
      },
    }, { status: 200, headers });
  } catch (error) {
    console.error("[MPESA STATUS API ERROR]", error);
    return NextResponse.json({ success: false, error: "Could not check payment status." }, { status: 500, headers });
  }
}
