import { pool, q } from "./db";
import { decryptSecret } from "./crypto";
import { buildConnector } from "./connectors";
import type { Provider } from "./connectors/contract";

// Thresholds live here, not in the queries.
export const RULES = {
  goesColdDays: 7,
  deadlineHours: 48,
  dailyCallCap: 25,
  // Stages that should never land on the call list.
  quietStages: "(closed|trash|past client|unqualified|dead|do not contact)",
};

export const AUTO_MODE_MAX_HOURS = 24;

// Looks at one workspace's data and adds tasks to the queue.
// A rule fires once per subject per day, so running this twice adds nothing.
export async function evaluateRules(workspaceId: string): Promise<number> {
  const db = pool();
  let created = 0;

  const [{ n: firedToday }] = await q<{ n: string }>(
    "select count(*) n from rule_firings where workspace_id = $1 and rule_id = 'goes_cold' and fired_on = current_date",
    [workspaceId],
  );
  const room = RULES.dailyCallCap - Number(firedToday);
  if (room > 0) {
    const cold = await q<{ id: string; full_name: string | null; stage: string | null; days: number | null }>(
      `select c.id, c.full_name, c.stage, extract(day from now() - c.last_contact_at)::int as days
         from contacts c
        where c.workspace_id = $1
          and (c.last_contact_at is null or c.last_contact_at < now() - make_interval(days => $2))
          and coalesce(lower(c.stage), '') !~ $3
          and not exists (select 1 from tasks t where t.contact_id = c.id and t.task_type = 'follow_up_call' and t.status in ('queued','running','needs_approval'))
          and not exists (select 1 from rule_firings f where f.workspace_id = c.workspace_id and f.rule_id = 'goes_cold' and f.subject_id = c.id and f.fired_on = current_date)
        order by c.last_contact_at desc nulls last
        limit $4`,
      [workspaceId, RULES.goesColdDays, RULES.quietStages, room],
    );
    for (const c of cold) {
      const fired = await db.query<{ id: string }>(
        `insert into rule_firings (workspace_id, rule_id, subject_type, subject_id, fired_on, action_required)
         values ($1, 'goes_cold', 'contact', $2, current_date, '1 call') on conflict do nothing returning id`,
        [workspaceId, c.id],
      );
      if (!fired.rowCount) continue;
      const why = c.days == null ? "No contact on record." : `No contact in ${c.days} days.`;
      await db.query(
        `insert into tasks (workspace_id, module, task_type, risk, title, summary, contact_id, rule_firing_id)
         values ($1, 'leads', 'follow_up_call', 'internal', $2, $3, $4, $5)`,
        [workspaceId, `Call ${c.full_name ?? "this lead"}`, `${why} Stage: ${c.stage ?? "none"}.`, c.id, fired.rows[0].id],
      );
      created++;
    }
  }

  const due = await q<{ deal_id: string; label: string; due_at: Date; address: string | null }>(
    `select dd.deal_id, dd.label, dd.due_at, d.address
       from deal_dates dd join deals d on d.id = dd.deal_id
      where dd.workspace_id = $1 and dd.completed_at is null
        and dd.due_at < now() + make_interval(hours => $2) and dd.due_at > now() - interval '7 days'
        and d.status in ('active','pending')`,
    [workspaceId, RULES.deadlineHours],
  );
  for (const d of due) {
    const fired = await db.query<{ id: string }>(
      `insert into rule_firings (workspace_id, rule_id, subject_type, subject_id, fired_on, breaks_at, action_required)
       values ($1, $2, 'deal', $3, current_date, $4, 'Confirm it is done') on conflict do nothing returning id`,
      [workspaceId, `deadline:${d.label}`, d.deal_id, d.due_at],
    );
    if (!fired.rowCount) continue;
    const open = await db.query(
      "select 1 from tasks where deal_id = $1 and task_type = 'deadline_check' and draft->>'label' = $2 and status = 'queued'",
      [d.deal_id, d.label],
    );
    if (open.rowCount) continue;
    await db.query(
      `insert into tasks (workspace_id, module, task_type, risk, title, summary, deal_id, rule_firing_id, draft)
       values ($1, 'deals', 'deadline_check', 'internal', $2, $3, $4, $5, $6)`,
      [workspaceId, `${d.label} due: ${d.address ?? "deal"}`, `Due ${d.due_at.toISOString().slice(0, 10)}. Mark it done when it is handled.`, d.deal_id, fired.rows[0].id, JSON.stringify({ label: d.label })],
    );
    created++;
  }
  return created;
}

export interface RunResult { ok: boolean; message: string }

// Runs one queued task for one workspace. `approvedBy` is the member who tapped the button,
// or null when Auto Mode runs it.
export async function runTask(workspaceId: string, taskId: string, approvedBy: string | null): Promise<RunResult> {
  const db = pool();
  const claim = await db.query<{ id: string; task_type: string; risk: string; title: string; contact_id: string | null; deal_id: string | null; draft: { label?: string } | null }>(
    "update tasks set status = 'running' where id = $1 and workspace_id = $2 and status = 'queued' returning id, task_type, risk, title, contact_id, deal_id, draft",
    [taskId, workspaceId],
  );
  const task = claim.rows[0];
  if (!task) return { ok: false, message: "That task is not waiting to run." };
  const back = (error: string): Promise<unknown> => db.query("update tasks set status = 'queued', error = $2 where id = $1", [task.id, error]);

  // Anything a client sees must have a person behind it. Auto Mode can never send it.
  if (task.risk === "client_facing" && !approvedBy) {
    await back("Needs your approval.");
    return { ok: false, message: "Needs your approval." };
  }

  if (task.task_type === "deadline_check") {
    await db.query("update deal_dates set completed_at = now() where workspace_id = $1 and deal_id = $2 and label = $3", [workspaceId, task.deal_id, task.draft?.label ?? ""]);
    await db.query("update tasks set status = 'done', finished_at = now(), approved_by = $2, approved_at = now(), error = null where id = $1", [task.id, approvedBy]);
    return { ok: true, message: "Marked done." };
  }

  if (task.task_type !== "follow_up_call") {
    await back("This task type cannot run yet.");
    return { ok: false, message: "This task type cannot run yet." };
  }

  // Take the credit first so two runs can never spend the same one.
  const paid = await db.query("update workspaces set credits_balance = credits_balance - 1 where id = $1 and credits_balance > 0 returning credits_balance", [workspaceId]);
  if (!paid.rowCount) {
    await back("Out of credits.");
    return { ok: false, message: "Out of credits." };
  }
  try {
    const [target] = await q<{ external_id: string; provider: Provider; credentials_encrypted: Buffer }>(
      `select c.external_id, cc.provider, cc.credentials_encrypted
         from contacts c join crm_connections cc on cc.id = c.connection_id
        where c.id = $1 and c.workspace_id = $2`,
      [task.contact_id, workspaceId],
    );
    if (!target) throw new Error("The contact is no longer in your CRM.");
    const crm = buildConnector(target.provider, decryptSecret(target.credentials_encrypted));
    if (!crm.addTask) throw new Error("This CRM is read-only for now.");
    const made = await crm.addTask(target.external_id, task.title, new Date());
    await db.query("update tasks set status = 'done', finished_at = now(), approved_by = $2, approved_at = case when $2::uuid is null then null else now() end, error = null where id = $1", [task.id, approvedBy]);
    await db.query("insert into credit_ledger (workspace_id, delta, reason, task_id) values ($1, -1, 'task run', $2)", [workspaceId, task.id]);
    await db.query(
      "insert into action_log (workspace_id, task_id, channel, target, payload, approved_by) values ($1, $2, 'crm_task', $3, $4, $5)",
      [workspaceId, task.id, target.external_id, JSON.stringify({ title: task.title, crmTaskId: made.externalId, auto: !approvedBy }), approvedBy],
    );
    return { ok: true, message: "Added to your CRM." };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Unknown error";
    await db.query("update workspaces set credits_balance = credits_balance + 1 where id = $1", [workspaceId]);
    await db.query("update tasks set status = 'failed', error = $2, finished_at = now() where id = $1", [task.id, error]);
    return { ok: false, message: error };
  }
}

// While Auto Mode is on, runs the safe tasks without a tap. Stops when credits run out.
export async function runAuto(workspaceId: string): Promise<number> {
  const [ws] = await q<{ on: boolean }>("select coalesce(auto_mode_until > now(), false) as on from workspaces where id = $1", [workspaceId]);
  if (!ws?.on) return 0;
  const ready = await q<{ id: string }>(
    "select id from tasks where workspace_id = $1 and status = 'queued' and risk = 'internal' and task_type = 'follow_up_call' order by created_at",
    [workspaceId],
  );
  let ran = 0;
  for (const t of ready) {
    const r = await runTask(workspaceId, t.id, null);
    if (r.ok) ran++;
    else if (r.message === "Out of credits.") break;
  }
  return ran;
}

export async function setAutoMode(workspaceId: string, hours: number): Promise<void> {
  const h = Math.max(0, Math.min(AUTO_MODE_MAX_HOURS, Math.floor(hours)));
  await q("update workspaces set auto_mode_until = case when $2 = 0 then null else now() + make_interval(hours => $2) end where id = $1", [workspaceId, h]);
}

export async function addCredits(workspaceId: string, setTo: number, reason: string): Promise<void> {
  const [before] = await q<{ credits_balance: number }>("select credits_balance from workspaces where id = $1", [workspaceId]);
  if (!before) return;
  await q("update workspaces set credits_balance = $2 where id = $1", [workspaceId, setTo]);
  await q("insert into credit_ledger (workspace_id, delta, reason) values ($1, $2, $3)", [workspaceId, setTo - before.credits_balance, reason]);
}
