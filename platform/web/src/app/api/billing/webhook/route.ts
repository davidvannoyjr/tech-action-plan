import { applyStripeEvent, stripe } from "@/lib/billing";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const sig = req.headers.get("stripe-signature");
  if (!secret || !sig) return Response.json({ error: "Not configured" }, { status: 400 });
  let event;
  try {
    // The raw body is required. A parsed body breaks the signature check.
    event = await stripe().webhooks.constructEventAsync(await req.text(), sig, secret);
  } catch {
    return Response.json({ error: "Bad signature" }, { status: 400 });
  }
  const result = await applyStripeEvent(event);
  return Response.json({ received: true, result });
}
