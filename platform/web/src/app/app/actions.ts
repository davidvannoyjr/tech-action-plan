"use server";
import { revalidatePath } from "next/cache";
import { q } from "@/lib/db";
import { hasAccess, requireMember } from "@/lib/session";
import { AUTO_MODE_MAX_HOURS, runAuto, runTask, setAutoMode } from "@/lib/queue";
import { moveWidget, resetWidgets, setWidget } from "@/lib/widgets";

// Every action starts from the signed-in member. The workspace never comes from the form.

export async function startAutoMode(formData: FormData) {
  const m = await requireMember();
  if (!hasAccess(m)) return;
  const hours = Number(formData.get("hours"));
  if (!Number.isFinite(hours) || hours < 1 || hours > AUTO_MODE_MAX_HOURS) return;
  await setAutoMode(m.workspaceId, hours);
  await runAuto(m.workspaceId);
  revalidatePath("/app");
}

export async function stopAutoMode() {
  const m = await requireMember();
  await setAutoMode(m.workspaceId, 0);
  revalidatePath("/app");
}

export async function runTaskAction(formData: FormData) {
  const m = await requireMember();
  if (!hasAccess(m)) return;
  await runTask(m.workspaceId, String(formData.get("taskId")), m.memberId);
  revalidatePath("/app");
}

export async function dismissTask(formData: FormData) {
  const m = await requireMember();
  await q("update tasks set status = 'dismissed', finished_at = now() where id = $1 and workspace_id = $2 and status in ('queued','failed')", [String(formData.get("taskId")), m.workspaceId]);
  revalidatePath("/app");
}

export async function toggleWidget(formData: FormData) {
  const m = await requireMember();
  await setWidget(m.workspaceId, String(formData.get("key")), formData.get("enabled") === "1");
  revalidatePath("/app");
  revalidatePath("/app/settings");
}

export async function moveWidgetAction(formData: FormData) {
  const m = await requireMember();
  await moveWidget(m.workspaceId, String(formData.get("key")), formData.get("dir") === "up" ? -1 : 1);
  revalidatePath("/app");
  revalidatePath("/app/settings");
}

export async function resetLayout() {
  const m = await requireMember();
  await resetWidgets(m.workspaceId);
  revalidatePath("/app");
  revalidatePath("/app/settings");
}
