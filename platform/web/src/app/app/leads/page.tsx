import { q } from "@/lib/db";
import { requireMember } from "@/lib/session";

export default async function Leads() {
  const m = await requireMember();
  // Oldest contact first. The ranked call list replaces this in week 2.
  const rows = await q<{ id: string; full_name: string | null; stage: string | null; last_contact_at: Date | null }>(
    `select id, full_name, stage, last_contact_at from contacts
      where workspace_id = $1 order by last_contact_at asc nulls first limit 50`,
    [m.workspaceId],
  );
  return (
    <main className="wrap">
      <h1>Leads</h1>
      <p className="sub">Longest without contact first. Top 50.</p>
      <div className="card">
        {rows.length === 0 && <p className="sub">No contacts yet. Connect your CRM first.</p>}
        {rows.map((r) => (
          <div className="row" key={r.id}>
            <div><strong>{r.full_name ?? "No name"}</strong><p className="sub">{r.stage ?? "No stage"}</p></div>
            <span className="sub">{r.last_contact_at ? r.last_contact_at.toLocaleDateString("en-US") : "Never"}</span>
          </div>
        ))}
      </div>
    </main>
  );
}
