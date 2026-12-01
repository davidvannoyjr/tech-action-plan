import { q } from "@/lib/db";
import { requireMember } from "@/lib/session";
import { connectFub, syncNow } from "./actions";

export default async function Connect({ searchParams }: PageProps<"/app/connect">) {
  const m = await requireMember();
  const { error } = await searchParams;
  const [conn] = await q<{ status: string; last_sync_at: Date | null }>(
    "select status, last_sync_at from crm_connections where workspace_id = $1 and provider = 'follow_up_boss'",
    [m.workspaceId],
  );
  return (
    <main className="wrap">
      <h1>CRM</h1>
      <form className="card" action={connectFub}>
        <h2>Follow Up Boss</h2>
        {conn && <span className={`pill ${conn.status === "active" ? "ok" : "warn"}`}>{conn.status === "active" ? "Connected" : "Needs a new key"}</span>}
        <p className="sub">In Follow Up Boss, open Admin, then API, and copy your key. We store it encrypted.</p>
        <label>API key<input name="apiKey" type="password" required autoComplete="off" /></label>
        {typeof error === "string" && <p className="err" role="alert">{error}</p>}
        <button className="btn">{conn ? "Replace key and sync" : "Connect and sync"}</button>
      </form>
      {conn && (<form action={syncNow}><button className="btn ghost">Sync now</button></form>)}
      <div className="card"><h2>Coming next</h2><p className="sub">Lofty, Sure Send, and GoHighLevel.</p></div>
    </main>
  );
}
