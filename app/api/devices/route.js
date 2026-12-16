// This endpoint remains a demo placeholder. The secure customer device
// management flow (OTP verification, entitlement checks, and router changes)
// is not implemented by the uploaded project yet.
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");

  if (!userId) {
    return Response.json({ success: false, error: "User ID is required" }, { status: 400 });
  }

  return Response.json({
    success: true,
    message: "Customer device management is not configured yet.",
    devices: [],
    demoMode: true,
  });
}

export async function POST() {
  return Response.json({
    success: false,
    error: "Customer device registration is not available yet.",
    demoMode: true,
  }, { status: 501 });
}
