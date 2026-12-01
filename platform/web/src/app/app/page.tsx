import Link from "next/link";
import { q } from "@/lib/db";
import { hasAccess, requireMember, type Member } from "@/lib/session";
import { getWidgets, type WidgetKey } from "@/lib/widgets";
import { dismissTask, runTaskAction, startAutoMode, stopAutoMode } from "./actions";

interface TaskRow { id: string; task_type: string; title: string; summary: string | null; status: string; error: string | null; approved_by: string | null }

async function AutoMode({ m }: { m: Member }) {
  const [ws] = await q<{ until: Date | null; on: boolean }>(
    "select auto_mode_until as until, coalesce(auto_mode_until > now(), false) as on from workspaces where id = $1",
    [m.workspaceId],
  );
  return (
    <div className="card dark">
      <h2>Auto Mode</h2>
      {ws.on ? (
        <>
          <p className="sub">On until {ws.until!.toLocaleString("en-US", { timeZone: m.timezone, hour: "numeric", minute: "2-digit", month: "short", day: "numeric" })}. Call reminders go to your CRM without a tap.</p>
          <form action={stopAutoMode}><button className="btn ghost">Stop Auto Mode</button></form>
        </>
      ) : (
        <form action={startAutoMode}>
          <p className="sub">Call reminders go to your CRM without a tap. Anything a client sees still waits for you.</p>
          <label>Run for
            <select name="hours" defaultValue="2">
              <option value="1">1 hour</option><option value="2">2 hours</option><option value="4">4 hours</option>
              <option value="8">8 hours</option><option value="24">24 hours</option>
            </select>
          </label>
          <button className="btn">Start Auto Mode</button>
        </form>
      )}
    </div>
  );
}

async function Counts({ m }: { m: Member }) {
  const [c] = await q<{ contacts: string; deals: string; deadlines: string }>(
    `select (select count(*) from contacts where workspace_id = $1) as contacts,
            (select count(*) from deals where workspace_id = $1 and status in ('active','pending')) as deals,
            (select count(*) from deal_dates where workspace_id = $1 and completed_at is null and due_at < now() + interval '48 hours') as deadlines`,
    [m.workspaceId],
  );
  return (
    <div className="tiles">
      <div className="tile"><b>{c.contacts}</b><span>Contacts</span></div>
      <div className="tile"><b>{c.deals}</b><span>Open deals</span></div>
      <div className="tile"><b>{c.deadlines}</b><span>Due in 48h</span></div>
    </div>
  );
}

async function Queue({ m }: { m: Member }) {
  const rows = await q<TaskRow>(
    "select id, task_type, title, summary, status, error, approved_by from tasks where workspace_id = $1 and status in ('queued','failed') order by (task_type = 'deadline_check') desc, created_at limit 30",
    [m.workspaceId],
  );
  return (
    <section className="stack">
      <h2>Waiting for you ({rows.length})</h2>
      {rows.length === 0 && <div className="card"><p className="sub">Nothing is waiting. New tasks appear after each sync.</p></div>}
      {rows.map((t) => (
        <div className="card" key={t.id}>
          <span className={`pill ${t.task_type === "deadline_check" ? "warn" : "info"}`}>{t.task_type === "deadline_check" ? "Deadline" : "Call"}</span>
          <strong>{t.title}</strong>
          {t.summary && <p className="sub">{t.summary}</p>}
          {t.error && <p className="err">{t.error}</p>}
          <div className="pair">
            {t.status === "queued" && (
              <form action={runTaskAction}><input type="hidden" name="taskId" value={t.id} /><button className="btn">{t.task_type === "deadline_check" ? "Mark done" : "Add to CRM (1 credit)"}</button></form>
            )}
            <form action={dismissTask}><input type="hidden" name="taskId" value={t.id} /><button className="btn ghost">Dismiss</button></form>
          </div>
        </div>
      ))}
    </section>
  );
}

async function Done({ m }: { m: Member }) {
  const rows = await q<TaskRow>(
    "select id, task_type, title, summary, status, error, approved_by from tasks where workspace_id = $1 and status = 'done' order by finished_at desc limit 5",
    [m.workspaceId],
  );
  if (rows.length === 0) return null;
  return (
    <section className="stack">
      <h2>Done</h2>
      <div className="card">
        {rows.map((t) => (
          <div className="row" key={t.id}><span>{t.title}</span><span className="sub">{t.approved_by ? "You" : "Auto"}</span></div>
        ))}
      </div>
    </section>
  );
}

async function Sync({ m }: { m: Member }) {
  const conns = await q<{ provider: string; last_sync_at: Date | null; last_sync_error: string | null }>(
    "select provider, last_sync_at, last_sync_error from crm_connections where workspace_id = $1",
    [m.workspaceId],
  );
  return (
    <>
      {conns.map((c) => (
        <div className="card" key={c.provider}>
          {c.last_sync_error ? <span className="pill warn">Sync problem</span> : <span className="pill ok">Synced</span>}
          <p className="sub">
            {c.last_sync_at ? `Last good sync: ${c.last_sync_at.toLocaleString("en-US", { timeZone: m.timezone })}.` : "No sync has finished yet."}
            {c.last_sync_error ? " Showing the last good data." : ""}
          </p>
        </div>
      ))}
    </>
  );
}

const BLOCKS: Record<WidgetKey, (p: { m: Member }) => Promise<React.ReactNode>> = { auto_mode: AutoMode, counts: Counts, queue: Queue, done: Done, sync: Sync };

export default async function Today() {
  const m = await requireMember();
  const [{ n: connected }] = await q<{ n: string }>("select count(*) n from crm_connections where workspace_id = $1", [m.workspaceId]);
  const widgets = (await getWidgets(m.workspaceId)).filter((w) => w.enabled);
  return (
    <main className="wrap">
      <div className="headline"><h1>Today</h1><Link className="pill info" href="/app/billing">{m.credits} credits</Link></div>
      {!hasAccess(m) && (
        <div className="card"><span className="pill warn">Billing needed</span><p className="sub">Your plan is not active. Syncing is paused.</p><Link className="btn" href="/app/billing">Fix billing</Link></div>
      )}
      {connected === "0" ? (
        <div className="card">
          <h2>Connect your CRM</h2>
          <p className="sub">Nothing shows here until your contacts are synced.</p>
          <Link className="btn" href="/app/connect">Connect Follow Up Boss</Link>
        </div>
      ) : (
        widgets.map((w) => { const Block = BLOCKS[w.key]; return <Block key={w.key} m={m} />; })
      )}
      <p className="sub"><Link href="/app/settings">Edit this screen</Link></p>
    </main>
  );
}
