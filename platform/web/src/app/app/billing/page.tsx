import { q } from "@/lib/db";
import { planFor } from "@/lib/plans";
import { requireMember } from "@/lib/session";

const LABEL: Record<string, string> = { trialing: "Beta trial", active: "Active", past_due: "Payment failed", canceled: "Canceled", incomplete: "Not finished" };

export default async function Billing() {
  const m = await requireMember();
  const plan = planFor(m.plan);
  const good = m.subscriptionStatus === "active";
  const ledger = await q<{ id: string; delta: number; reason: string; created_at: Date }>(
    "select id, delta, reason, created_at from credit_ledger where workspace_id = $1 order by created_at desc limit 10",
    [m.workspaceId],
  );
  return (
    <main className="wrap">
      <h1>Billing</h1>
      <div className="card">
        <span className={`pill ${good || m.subscriptionStatus === "trialing" ? "ok" : "warn"}`}>{LABEL[m.subscriptionStatus] ?? m.subscriptionStatus}</span>
        <h2>{plan.label}: ${plan.priceUsd} a month</h2>
        <p className="sub">{plan.creditsPerMonth} credits each month. One credit runs one task. Cancel any time.</p>
        {!good && (<form action="/api/billing/checkout" method="post"><button className="btn">Start subscription</button></form>)}
      </div>
      <div className="card">
        <h2>{m.credits} credits left</h2>
        {ledger.length === 0 && <p className="sub">No credits used yet.</p>}
        {ledger.map((l) => (
          <div className="row" key={l.id}><span>{l.reason}</span><span className="sub">{l.delta > 0 ? `+${l.delta}` : l.delta} on {l.created_at.toLocaleDateString("en-US", { timeZone: m.timezone })}</span></div>
        ))}
      </div>
    </main>
  );
}
