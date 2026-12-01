import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { q } from "./db";

export interface Member {
  memberId: string;
  workspaceId: string;
  workspaceName: string;
  email: string;
  fullName: string | null;
  role: string;
  subscriptionStatus: string;
  plan: string;
  credits: number;
  timezone: string;
}

export async function currentMember(): Promise<Member | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const rows = await q<Member>(
    `select m.id as "memberId", m.workspace_id as "workspaceId", w.name as "workspaceName",
            m.email, m.full_name as "fullName", m.role, w.subscription_status as "subscriptionStatus",
            w.plan, w.credits_balance as credits, m.timezone
       from members m join workspaces w on w.id = m.workspace_id
      where m.auth_user_id = $1`,
    [session.user.id],
  );
  return rows[0] ?? null;
}

// Use at the top of every signed-in page and action.
export async function requireMember(): Promise<Member> {
  const m = await currentMember();
  if (!m) redirect("/sign-in");
  return m;
}

export function hasAccess(m: Member): boolean {
  return m.subscriptionStatus === "trialing" || m.subscriptionStatus === "active";
}
