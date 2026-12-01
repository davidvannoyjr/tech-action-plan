import Link from "next/link";
import { q } from "@/lib/db";
import { hasAccess, requireMember } from "@/lib/session";

export default async function Today() {
  const m = await requireMember();
  const [counts] = await q<{ contacts: string; deals: string; deadlines: string }>(
    `select (select count(*) from contacts where workspace_id = $1) as contacts,
            (select count(*) from deals where workspace_id = $1 and status in ('active','pending')) as deals,
            (select count(*) from deal_dates where workspace_id = $1 and completed_at is null and due_at < now() + interval '48 hours') as deadlines`,
    [m.workspaceId],
  );
  const conns = await q<{ provider: string; last_sync_at: Date | null; last_sync_error: string | null }>(
    "select provider, last_sync_at, last_sync_error from crm_connections where workspace_id = $1",
    [m.workspaceId],
  );
  return (
    <main className="wrap">
      <h1>Today</h1>
      {!hasAccess(m) && (
        <div className="card"><span className="pill warn">Billing needed</span><p className="sub">Your plan is not active. Syncing is paused.</p><Link className="btn" href="/app/billing">Fix billing</Link></div>
      )}
      {conns.length === 0 ? (
        <div className="card">
          <h2>Connect your CRM</h2>
          <p className="sub">Nothing shows here until your contacts are synced.</p>
          <Link className="btn" href="/app/connect">Connect Follow Up Boss</Link>
        </div>
      ) : (
        <>
          <div className="tiles">
            <div className="tile"><b>{counts.contacts}</b><span>Contacts</span></div>
            <div className="tile"><b>{counts.deals}</b><span>Open deals</span></div>
            <div className="tile"><b>{counts.deadlines}</b><span>Due in 48h</span></div>
          </div>
          {conns.map((c) => (
            <div className="card" key={c.provider}>
              {c.last_sync_error ? <span className="pill warn">Sync problem</span> : <span className="pill ok">Synced</span>}
              <p className="sub">
                {c.last_sync_at ? `Last good sync: ${c.last_sync_at.toLocaleString("en-US")}.` : "No sync has finished yet."}
                {c.last_sync_error ? " Showing the last good data." : ""}
              </p>
            </div>
          ))}
        </>
      )}
    </main>
  );
}
