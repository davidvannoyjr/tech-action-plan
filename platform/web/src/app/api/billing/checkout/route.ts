import { currentMember } from "@/lib/session";
import { stripe } from "@/lib/billing";

export async function POST(req: Request) {
  const member = await currentMember();
  if (!member) return Response.redirect(new URL("/sign-in", req.url), 303);
  if (!process.env.STRIPE_PRICE_ID) return Response.json({ error: "Billing is not set up yet" }, { status: 503 });
  const origin = new URL(req.url).origin;
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
    client_reference_id: member.workspaceId,
    customer_email: member.email,
    success_url: `${origin}/app/billing?done=1`,
    cancel_url: `${origin}/app/billing`,
  });
  return Response.redirect(session.url!, 303);
}
