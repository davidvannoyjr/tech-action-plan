import type { Capabilities, CrmConnector, NormalContact, NormalDeal, Page } from "./contract";
import { LAUNCH_CAPABILITIES } from "./contract";

const DEFAULT_BASE = "https://api.followupboss.com/v1";

interface FubPerson {
  id: number;
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  stage?: string | null;
  source?: string | null;
  lastActivity?: string | null;
  emails?: { value?: string; isPrimary?: boolean | number }[];
  phones?: { value?: string; isPrimary?: boolean | number }[];
}

interface FubDeal {
  id: number;
  name?: string | null;
  pipelineName?: string | null;
  stageName?: string | null;
  status?: string | null;
  price?: number | null;
  projectedCloseDate?: string | null;
  people?: { id: number }[];
}

function date(v: string | null | undefined): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function primary(list: { value?: string; isPrimary?: boolean | number }[] | undefined): string | null {
  if (!list || list.length === 0) return null;
  return (list.find((x) => x.isPrimary) ?? list[0]).value ?? null;
}

function dealKind(pipeline: string): NormalDeal["kind"] {
  const p = pipeline.toLowerCase();
  if (p.includes("seller") || p.includes("listing")) return "listing";
  return "buyer_contract";
}

function dealStatus(stage: string, status: string): NormalDeal["status"] {
  const s = `${stage} ${status}`.toLowerCase();
  if (s.includes("closed") || s.includes("won")) return "closed";
  if (s.includes("cancel") || s.includes("lost") || s.includes("archiv") || s.includes("delet")) return "canceled";
  if (s.includes("pending") || s.includes("contract")) return "pending";
  if (s.includes("pre")) return "pre_listing";
  return "active";
}

export class FollowUpBossConnector implements CrmConnector {
  provider = "follow_up_boss" as const;
  capabilities: Capabilities = LAUNCH_CAPABILITIES.follow_up_boss;
  private base: string;

  constructor(private apiKey: string, opts: { baseUrl?: string } = {}) {
    this.base = (opts.baseUrl ?? DEFAULT_BASE).replace(/\/$/, "");
  }

  private async call(pathOrUrl: string, init: RequestInit = {}): Promise<unknown> {
    const url = pathOrUrl.startsWith("http") ? pathOrUrl : `${this.base}${pathOrUrl}`;
    // A cursor comes back from the CRM. Never follow it off the CRM's own host.
    if (!url.startsWith(`${this.base}/`)) throw new Error("Refusing to call a URL outside Follow Up Boss");
    const headers: Record<string, string> = {
      Authorization: `Basic ${Buffer.from(`${this.apiKey}:`).toString("base64")}`,
      Accept: "application/json",
    };
    if (init.body) headers["Content-Type"] = "application/json";
    if (process.env.FUB_SYSTEM) headers["X-System"] = process.env.FUB_SYSTEM;
    if (process.env.FUB_SYSTEM_KEY) headers["X-System-Key"] = process.env.FUB_SYSTEM_KEY;
    const res = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Follow Up Boss returned ${res.status}`);
    return res.json();
  }

  async verify(): Promise<{ ok: true } | { ok: false; reason: string }> {
    try {
      await this.call("/identity");
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : "Unknown error" };
    }
  }

  // Note: `since` is not applied yet. Each sync is a full pull, which is fine at beta size.
  async listContacts(opts: { since?: Date; cursor?: string }): Promise<Page<NormalContact>> {
    const data = (await this.call(opts.cursor ?? "/people?limit=100&fields=allFields")) as {
      people?: FubPerson[];
      _metadata?: { nextLink?: string | null };
    };
    const items = (data.people ?? []).map((p): NormalContact => ({
      externalId: String(p.id),
      fullName: p.name ?? ([p.firstName, p.lastName].filter(Boolean).join(" ") || null),
      email: primary(p.emails),
      phone: primary(p.phones),
      stage: p.stage ?? null,
      stageEnteredAt: null,
      lastContactAt: date(p.lastActivity),
      source: p.source ?? null,
      raw: p,
    }));
    return { items, cursor: data._metadata?.nextLink ?? null };
  }

  async listDeals(opts: { since?: Date; cursor?: string }): Promise<Page<NormalDeal>> {
    const data = (await this.call(opts.cursor ?? "/deals?limit=100")) as {
      deals?: FubDeal[];
      _metadata?: { nextLink?: string | null };
    };
    const items = (data.deals ?? []).map((d): NormalDeal => {
      const closing = date(d.projectedCloseDate);
      return {
        externalId: String(d.id),
        contactExternalId: d.people?.[0] ? String(d.people[0].id) : null,
        kind: dealKind(d.pipelineName ?? ""),
        status: dealStatus(d.stageName ?? "", d.status ?? ""),
        address: d.name ?? null,
        priceCents: typeof d.price === "number" ? Math.round(d.price * 100) : null,
        closingDate: closing,
        dates: closing ? [{ label: "Closing", dueAt: closing, completedAt: null }] : [],
        raw: d,
      };
    });
    return { items, cursor: data._metadata?.nextLink ?? null };
  }

  async addNote(contactExternalId: string, body: string): Promise<{ externalId: string }> {
    const r = (await this.call("/notes", {
      method: "POST",
      body: JSON.stringify({ personId: Number(contactExternalId), subject: "Note", body }),
    })) as { id: number };
    return { externalId: String(r.id) };
  }

  async addTask(contactExternalId: string, title: string, dueAt: Date): Promise<{ externalId: string }> {
    const r = (await this.call("/tasks", {
      method: "POST",
      body: JSON.stringify({ personId: Number(contactExternalId), name: title, type: "Follow Up", dueDate: dueAt.toISOString().slice(0, 10) }),
    })) as { id: number };
    return { externalId: String(r.id) };
  }
}
