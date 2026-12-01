import { pool, q } from "./db";

// The blocks an agent can show, hide, and reorder on the Today screen.
export const WIDGETS = [
  { key: "auto_mode", label: "Auto Mode", about: "Let safe tasks run without a tap, for a set time." },
  { key: "counts", label: "Numbers", about: "Contacts, open deals, and deadlines." },
  { key: "queue", label: "Task queue", about: "What is waiting for you." },
  { key: "done", label: "Done", about: "What was finished lately." },
  { key: "sync", label: "CRM status", about: "When your CRM last synced." },
] as const;

export type WidgetKey = (typeof WIDGETS)[number]["key"];

// Shown on the settings screen as not built yet. No fake switches.
export const COMING = ["Email", "Facebook", "Instagram", "LinkedIn", "Google Business", "Documents", "Routines", "Team"];

export interface WidgetState { key: WidgetKey; label: string; about: string; enabled: boolean }

export async function getWidgets(workspaceId: string): Promise<WidgetState[]> {
  const rows = await q<{ widget_key: string; enabled: boolean; position: number }>(
    "select widget_key, enabled, position from dashboard_widgets where workspace_id = $1",
    [workspaceId],
  );
  const saved = new Map(rows.map((r) => [r.widget_key, r]));
  return WIDGETS.map((w, i) => ({ ...w, enabled: saved.get(w.key)?.enabled ?? true, position: saved.get(w.key)?.position ?? i }))
    .sort((a, b) => a.position - b.position)
    .map(({ key, label, about, enabled }) => ({ key, label, about, enabled }));
}

async function save(workspaceId: string, list: WidgetState[]): Promise<void> {
  const db = pool();
  for (const [i, w] of list.entries()) {
    await db.query(
      `insert into dashboard_widgets (workspace_id, widget_key, enabled, position) values ($1,$2,$3,$4)
       on conflict (workspace_id, widget_key) do update set enabled = excluded.enabled, position = excluded.position`,
      [workspaceId, w.key, w.enabled, i],
    );
  }
}

export async function setWidget(workspaceId: string, key: string, enabled: boolean): Promise<void> {
  const list = await getWidgets(workspaceId);
  const w = list.find((x) => x.key === key);
  if (!w) return;
  w.enabled = enabled;
  await save(workspaceId, list);
}

export async function moveWidget(workspaceId: string, key: string, dir: -1 | 1): Promise<void> {
  const list = await getWidgets(workspaceId);
  const i = list.findIndex((x) => x.key === key);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await save(workspaceId, list);
}

export async function resetWidgets(workspaceId: string): Promise<void> {
  await q("delete from dashboard_widgets where workspace_id = $1", [workspaceId]);
}
