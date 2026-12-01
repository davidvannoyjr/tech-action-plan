import Stripe from "stripe";
import { q } from "./db";
import { addCredits } from "./queue";
import { planFor } from "./plans";

export function stripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

const STATUS: Record<string, string> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  unpaid: "past_due",
  canceled: "canceled",
  incomplete: "incomplete",
  incomplete_expired: "canceled",
  paused: "canceled",
};

// Applies one verified Stripe event to our tables.
export async function applyStripeEvent(event: Stripe.Event): Promise<string> {
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      const customer = typeof s.customer === "string" ? s.customer : s.customer?.id;
      if (!s.client_reference_id || !customer) return "ignored: missing workspace or customer";
      await q("update workspaces set stripe_customer_id = $2, subscription_status = 'active' where id = $1", [s.client_reference_id, customer]);
      return "workspace activated";
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
      const status = event.type === "customer.subscription.deleted" ? "canceled" : STATUS[sub.status] ?? "past_due";
      await q("update workspaces set subscription_status = $2 where stripe_customer_id = $1", [customer, status]);
      return `status set to ${status}`;
    }
    case "invoice.paid": {
      // A paid month refills the credits. Unused credits do not roll over.
      const inv = event.data.object;
      const customer = typeof inv.customer === "string" ? inv.customer : inv.customer?.id;
      const [ws] = await q<{ id: string; plan: string }>("select id, plan from workspaces where stripe_customer_id = $1", [customer]);
      if (!ws) return "ignored: unknown customer";
      await addCredits(ws.id, planFor(ws.plan).creditsPerMonth, "monthly refill");
      return "credits refilled";
    }
    default:
      return "ignored";
  }
}
