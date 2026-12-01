import { requireMember } from "@/lib/session";

const LABEL: Record<string, string> = { trialing: "Beta trial", active: "Active", past_due: "Payment failed", canceled: "Canceled", incomplete: "Not finished" };

export default async function Billing() {
  const m = await requireMember();
  const good = m.subscriptionStatus === "active";
  return (
    <main className="wrap">
      <h1>Billing</h1>
      <div className="card">
        <span className={`pill ${good || m.subscriptionStatus === "trialing" ? "ok" : "warn"}`}>{LABEL[m.subscriptionStatus] ?? m.subscriptionStatus}</span>
        <h2>Beta, solo agent: $59 a month</h2>
        <p className="sub">All four modules. One CRM connection. Cancel any time.</p>
        {!good && (<form action="/api/billing/checkout" method="post"><button className="btn">Start subscription</button></form>)}
      </div>
    </main>
  );
}
