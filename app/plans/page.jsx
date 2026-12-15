
"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Header from "../../components/header";
import MpesaPaymentMonitor from "../../components/mpesa-payment-monitor";

const plans = [
  { id: "1-hour", name: "1 Hour Unlimited", price: 10, durationMinutes: 60, validity: "1 Hour" },
  { id: "3-hours", name: "3 Hours Unlimited", price: 25, durationMinutes: 180, validity: "3 Hours" },
  { id: "8-hours", name: "8 Hours Unlimited", price: 50, durationMinutes: 480, validity: "8 Hours" },
  { id: "24-hours", name: "24 Hours Unlimited", price: 80, durationMinutes: 1440, validity: "24 Hours" },
  { id: "2-days", name: "2 Days Unlimited", price: 150, durationMinutes: 2880, validity: "2 Days" },
  { id: "weekly", name: "Weekly Unlimited", price: 250, durationMinutes: 10080, validity: "7 Days" },
  { id: "monthly-one", name: "Monthly — 1 Device", price: 600, durationMinutes: 43200, validity: "30 Days" },
  { id: "monthly-two", name: "Monthly — 2 Devices", price: 800, durationMinutes: 43200, validity: "30 Days" },
  { id: "monthly-three", name: "Monthly — 3 Devices", price: 950, durationMinutes: 43200, validity: "30 Days" },
  { id: "monthly-unlimited", name: "Monthly Unlimited", price: 1100, durationMinutes: 43200, validity: "30 Days" },
];

function PaymentContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const macAddress = searchParams.get("macAddress") || "";
  const ipAddress = searchParams.get("ipAddress") || "";
  const linkLogin = searchParams.get("linkLogin") || "";
  const linkOrig = searchParams.get("linkOrig") || "";

  const selectedPlanId = searchParams.get("plan") || "";
  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId);

  const [modalOpen, setModalOpen] = useState(false);
  const [mpesaPhone, setMpesaPhone] = useState("");
  const [paymentStarted, setPaymentStarted] = useState(false);
  const [checkoutRequestId, setCheckoutRequestId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function selectPlan(plan) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("plan", plan.id);

    router.replace(`/plans?${params.toString()}`, { scroll: false });

    setError("");
    setCheckoutRequestId("");
    setPaymentStarted(false);
    setModalOpen(true);
  }

  function closeModal() {
    if (loading || paymentStarted) return;

    setModalOpen(false);
    setError("");
  }

  async function handlePayment(event) {
    event.preventDefault();
    setError("");

    if (!selectedPlan) {
      setError("Please select a Wi-Fi plan first.");
      return;
    }

    const phone = mpesaPhone.trim().replace(/\s+/g, "");

    if (
      !/^(?:07|01)\d{8}$/.test(phone) &&
      !/^254(?:7|1)\d{8}$/.test(phone)
    ) {
      setError("Enter a valid Kenyan phone number.");
      return;
    }

    if (!macAddress) {
      setError(
        "Device information missing. Disconnect and reconnect to the Wi-Fi."
      );
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/mpesa/stkpush", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phoneNumber: phone,
          planId: selectedPlan.id,
          macAddress,
          ipAddress,
          linkLogin,
          linkOrig,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.success || !data.checkoutRequestId) {
        throw new Error(
          data.message ||
            data.error ||
            "Could not initiate M-Pesa payment. Please try again."
        );
      }

      setCheckoutRequestId(data.checkoutRequestId);
      setPaymentStarted(true);
    } catch (err) {
      setError(err.message || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function changePlan() {
    setModalOpen(false);
    setPaymentStarted(false);
    setCheckoutRequestId("");
    setError("");
  }

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <Header />

      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[0.25em] text-emerald-400">
            Nairika Labs Wi-Fi
          </p>

          <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">
            Choose Your Wi-Fi Plan
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-slate-300">
            Select a package, pay securely with M-Pesa, and enjoy your connection.
          </p>
        </div>

        {/* Wi-Fi packages */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => (
            <button
              key={plan.id}
              type="button"
              onClick={() => selectPlan(plan)}
              className="group rounded-2xl border border-white/10 bg-white/5 p-5 text-left transition hover:-translate-y-1 hover:border-emerald-400 hover:bg-emerald-400/10"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold">{plan.name}</h2>

                <span className="rounded-full bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                  {plan.validity}
                </span>
              </div>

              <p className="mt-5 text-3xl font-bold">
                KES {plan.price.toLocaleString("en-KE")}
              </p>

              <p className="mt-4 text-sm font-semibold text-emerald-300">
                Select package →
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Small centred payment popup */}
      {modalOpen && selectedPlan && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={closeModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-modal-title"
            className="relative w-full max-w-[340px] rounded-2xl border border-white/10 bg-slate-900 p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            {!paymentStarted ? (
              <>
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={loading}
                  aria-label="Close"
                  className="absolute right-4 top-3 text-2xl text-slate-400 hover:text-white disabled:opacity-40"
                >
                  ×
                </button>

                <h2
                  id="payment-modal-title"
                  className="mb-5 pr-6 text-lg font-bold"
                >
                  M-Pesa Payment
                </h2>

                {/* Selected package and price */}
                <div className="mb-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-4 text-center">
                  <p className="text-xs text-slate-400">You are purchasing</p>

                  <h3 className="mt-1 text-base font-bold">
                    {selectedPlan.name}
                  </h3>

                  <p className="mt-2 text-3xl font-extrabold text-emerald-400">
                    KES {selectedPlan.price.toLocaleString("en-KE")}
                  </p>
                </div>

                <form onSubmit={handlePayment} className="space-y-4">
                  <div>
                    <label
                      htmlFor="mpesaPhone"
                      className="mb-2 block text-sm font-medium"
                    >
                      M-Pesa Number
                    </label>

                    <input
                      id="mpesaPhone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="0712345678"
                      value={mpesaPhone}
                      onChange={(event) => setMpesaPhone(event.target.value)}
                      required
                      disabled={loading}
                      className="w-full rounded-xl border border-white/15 bg-slate-950 px-4 py-3 text-white outline-none placeholder:text-slate-500 focus:border-emerald-400"
                    />
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-400/30 bg-red-400/10 p-2 text-xs text-red-200"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-emerald-400 px-4 py-3 font-bold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loading
                      ? "Sending prompt..."
                      : `Pay KES ${selectedPlan.price.toLocaleString("en-KE")}`}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={changePlan}
                  className="mt-4 w-full text-xs text-slate-400 hover:text-white"
                >
                  Change package
                </button>
              </>
            ) : (
              <>
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-400/15 text-2xl text-emerald-400">
                  ✓
                </div>

                <h2
                  id="payment-modal-title"
                  className="mt-3 text-center text-lg font-bold"
                >
                  Approve Payment
                </h2>

                <p className="mt-2 text-center text-sm text-slate-300">
                  Check your phone and enter your M-Pesa PIN to complete payment.
                </p>

                <div className="mt-4 rounded-xl bg-slate-950 p-3 text-center">
                  <p className="text-xs text-slate-400">{selectedPlan.name}</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-400">
                    KES {selectedPlan.price.toLocaleString("en-KE")}
                  </p>
                </div>

                {checkoutRequestId && (
                  <MpesaPaymentMonitor
                    checkoutRequestId={checkoutRequestId}
                    linkLogin={linkLogin}
                    linkOrig={linkOrig}
                  />
                )}

                <button
                  type="button"
                  onClick={() => {
                    setPaymentStarted(false);
                    setCheckoutRequestId("");
                    setError("");
                    setModalOpen(false);
                  }}
                  className="mt-4 w-full text-xs text-slate-400 underline hover:text-white"
                >
                  Return to packages
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

export default function PlansPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
          Loading Wi-Fi plans...
        </main>
      }
    >
      <PaymentContent />
    </Suspense>
  );
}
