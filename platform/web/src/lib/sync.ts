import { pool, q } from "./db";
import { decryptSecret } from "./crypto";
import { buildConnector } from "./connectors";
import type { Provider } from "./connectors/contract";
import { evaluateRules, runAuto } from "./queue";

const MAX_PAGES = 200;

export interface SyncResult {
  connectionId: string;
  ok: boolean;
  contacts: number;
  deals: number;
  error?: string;
}

// Pulls one CRM connection into our tables. Safe to run again and again.
export async function syncConnection(connectionId: string): Promise<SyncResult> {
  const [conn] = await q<{ id: string; workspace_id: string; provider: Provider; credentials_encrypted: Buffer }>(
    "select id, workspace_id, provider, credentials_encrypted from crm_connections where id = $1 and status <> 'paused'",
    [connectionId],
  );
  if (!conn) return { connectionId, ok: false, contacts: 0, deals: 0, error: "Connection not found" };

  let contacts = 0;
  let deals = 0;
  try {
    const crm = buildConnector(conn.provider, decryptSecret(conn.credentials_encrypted));
    const db = pool();

    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await crm.listContacts({ cursor });
      for (const c of res.items) {
        await db.query(
          `insert into contacts (workspace_id, connection_id, external_id, full_name, email, phone, stage, stage_entered_at, last_contact_at, source, raw, synced_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now())
           on conflict (connection_id, external_id) do update set
             full_name = excluded.full_name, email = excluded.email, phone = excluded.phone,
             stage_entered_at = case when contacts.stage is distinct from excluded.stage then now() else contacts.stage_entered_at end,
             stage = excluded.stage, last_contact_at = excluded.last_contact_at, source = excluded.source,
             raw = excluded.raw, synced_at = now()`,
          [conn.workspace_id, conn.id, c.externalId, c.fullName, c.email, c.phone, c.stage, c.stageEnteredAt, c.lastContactAt, c.source, JSON.stringify(c.raw)],
        );
        contacts++;
      }
      if (!res.cursor) break;
      cursor = res.cursor;
    }

    if (crm.capabilities.readDeals) {
      cursor = undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const res = await crm.listDeals({ cursor });
        for (const d of res.items) {
          const { rows } = await db.query<{ id: string }>(
            `insert into deals (workspace_id, connection_id, external_id, contact_id, kind, status, address, price_cents, closing_date, raw)
             values ($1,$2,$3,(select id from contacts where connection_id = $2 and external_id = $4),$5,$6,$7,$8,$9,$10)
             on conflict (connection_id, external_id) do update set
               contact_id = excluded.contact_id, kind = excluded.kind, status = excluded.status,
               address = excluded.address, price_cents = excluded.price_cents, closing_date = excluded.closing_date, raw = excluded.raw
             returning id`,
            [conn.workspace_id, conn.id, d.externalId, d.contactExternalId, d.kind, d.status, d.address, d.priceCents, d.closingDate, JSON.stringify(d.raw)],
          );
          // Keep one row per label. A date already marked done stays done.
          await db.query("delete from deal_dates where deal_id = $1 and completed_at is null and not (label = any($2))", [rows[0].id, d.dates.map((x) => x.label)]);
          for (const dt of d.dates) {
            await db.query(
              `insert into deal_dates (workspace_id, deal_id, label, due_at, completed_at) values ($1,$2,$3,$4,$5)
               on conflict (deal_id, label) do update set due_at = excluded.due_at`,
              [conn.workspace_id, rows[0].id, dt.label, dt.dueAt, dt.completedAt],
            );
          }
          deals++;
        }
        if (!res.cursor) break;
        cursor = res.cursor;
      }
    }

    await q("update crm_connections set last_sync_at = now(), last_sync_error = null, status = 'active' where id = $1", [conn.id]);
    // Fresh data in. Build today's tasks, then let Auto Mode work if it is on.
    await evaluateRules(conn.workspace_id);
    await runAuto(conn.workspace_id);
    return { connectionId, ok: true, contacts, deals };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Unknown error";
    // Keep the last good data. Record the failure so the screen can show it.
    await q(
      "update crm_connections set last_sync_error = $2, status = case when $2 like '%401%' then 'needs_reauth' else status end where id = $1",
      [conn.id, error],
    );
    return { connectionId, ok: false, contacts, deals, error };
  }
}

export async function syncAll(): Promise<SyncResult[]> {
  const rows = await q<{ id: string }>(
    `select c.id from crm_connections c join workspaces w on w.id = c.workspace_id
      where c.status = 'active' and w.subscription_status in ('trialing','active')`,
  );
  const out: SyncResult[] = [];
  for (const r of rows) out.push(await syncConnection(r.id));
  return out;
}
