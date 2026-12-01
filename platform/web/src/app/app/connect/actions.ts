"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { q } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { buildConnector } from "@/lib/connectors";
import { hasAccess, requireMember } from "@/lib/session";
import { syncConnection } from "@/lib/sync";

export async function connectFub(formData: FormData) {
  const m = await requireMember();
  if (!hasAccess(m)) redirect("/app/billing");
  const key = String(formData.get("apiKey") ?? "").trim();
  if (key.length < 10) redirect("/app/connect?error=" + encodeURIComponent("That key looks too short."));
  const check = await buildConnector("follow_up_boss", key).verify();
  if (!check.ok) redirect("/app/connect?error=" + encodeURIComponent("Follow Up Boss did not accept that key."));
  const [row] = await q<{ id: string }>(
    `insert into crm_connections (workspace_id, provider, access_mode, credentials_encrypted)
     values ($1, 'follow_up_boss', 'read_write', $2)
     on conflict (workspace_id, provider) do update set credentials_encrypted = excluded.credentials_encrypted, status = 'active', last_sync_error = null
     returning id`,
    [m.workspaceId, encryptSecret(key)],
  );
  await syncConnection(row.id);
  revalidatePath("/app");
  redirect("/app");
}

export async function syncNow() {
  const m = await requireMember();
  if (!hasAccess(m)) redirect("/app/billing");
  const rows = await q<{ id: string }>("select id from crm_connections where workspace_id = $1", [m.workspaceId]);
  for (const r of rows) await syncConnection(r.id);
  revalidatePath("/app");
  redirect("/app");
}
