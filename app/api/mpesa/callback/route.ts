
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseSafaricomDate(value: unknown): string | null {
  const raw = String(value ?? "");

  if (!/^\d{14}$/.test(raw)) return null;

  // Safaricom TransactionDate is Nairobi local time (UTC+03:00).
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T${raw.slice(8, 10)}:${raw.slice(10, 12)}:${raw.slice(12, 14)}+03:00`;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const callback = body?.Body?.stkCallback;

    if (!callback?.CheckoutRequestID) {
      console.error("M-Pesa callback missing CheckoutRequestID.");

      return NextResponse.json({
        ResultCode: 0,
        ResultDesc: "Callback received",
      });
    }

    const checkoutRequestId = String(callback.CheckoutRequestID);

    const merchantRequestId = callback.MerchantRequestID
      ? String(callback.MerchantRequestID)
      : null;

    const resultCode = Number(callback.ResultCode);
    const resultDesc = String(callback.ResultDesc || "");

    let receipt: string | null = null;
    let amount: number | null = null;
    let phoneNumber: string | null = null;
    let paidAt: string | null = null;

    if (resultCode === 0) {
      const items = callback.CallbackMetadata?.Item || [];

      const getValue = (name: string) =>
        items.find(
          (item: { Name?: string; Value?: unknown }) =>
            item.Name === name
        )?.Value ?? null;

      const rawReceipt = getValue("MpesaReceiptNumber");
      const rawAmount = getValue("Amount");
      const rawPhone = getValue("PhoneNumber");
      const rawDate = getValue("TransactionDate");

      receipt = rawReceipt == null ? null : String(rawReceipt);
      amount = rawAmount == null ? null : Number(rawAmount);
      phoneNumber = rawPhone == null ? null : String(rawPhone);
      paidAt = parseSafaricomDate(rawDate);

      if (!receipt || amount === null || !Number.isFinite(amount)) {
        console.error("Successful callback has incomplete metadata:", {
          checkoutRequestId,
          receipt,
          amount,
        });

        return NextResponse.json({
          ResultCode: 0,
          ResultDesc: "Callback received",
        });
      }
    }

    const { data, error } = await supabaseAdmin.rpc(
      "confirm_wifi_payment",
      {
        p_checkout_request_id: checkoutRequestId,
        p_merchant_request_id: merchantRequestId,
        p_result_code: resultCode,
        p_result_desc: resultDesc,
        p_receipt: receipt,
        p_amount: amount,
        p_phone_number: phoneNumber,
        p_paid_at: paidAt,
      }
    );

    if (error) {
      console.error("Supabase payment confirmation failed:", error);
      throw error;
    }

    if (!data || data.length === 0) {
      console.error(
        "No payment row matched callback:",
        checkoutRequestId
      );
    } else {
      console.log("M-PESA CALLBACK PROCESSED:", {
        checkoutRequestId,
        resultCode,
        payment: data[0],
      });
    }

    return NextResponse.json({
      ResultCode: 0,
      ResultDesc: "Accepted",
    });
  } catch (error) {
    console.error("M-Pesa callback/database error:", error);

    return NextResponse.json(
      {
        ResultCode: 0,
        ResultDesc: "Callback received",
      },
      { status: 200 }
    );
  }
}
