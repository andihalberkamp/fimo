import { NextResponse } from "next/server";
import { pushConfigured, removeSubscription, saveSubscription } from "@/lib/notify";

// POST { endpoint, keys: { p256dh, auth } } subscribes this device; DELETE { endpoint } unsubscribes it.
export async function POST(req: Request) {
  if (!pushConfigured()) return NextResponse.json({ error: "Push is not configured (VAPID keys)." }, { status: 503 });
  try {
    const sub = await req.json();
    if (typeof sub?.endpoint !== "string" || typeof sub?.keys?.p256dh !== "string" || typeof sub?.keys?.auth !== "string") {
      return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
    }
    await saveSubscription(sub);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Subscription could not be saved." }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const { endpoint } = await req.json().catch(() => ({}));
  if (typeof endpoint === "string") await removeSubscription(endpoint);
  return NextResponse.json({ ok: true });
}
