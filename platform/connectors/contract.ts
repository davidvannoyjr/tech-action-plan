// The contract every CRM adapter must meet.
// The rest of the app only talks to this shape, never to a CRM directly.

export type Provider = "follow_up_boss" | "lofty" | "sure_send" | "gohighlevel";

export interface NormalContact {
  externalId: string;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  stage: string | null;
  stageEnteredAt: Date | null;
  lastContactAt: Date | null;
  source: string | null;
  raw: unknown;
}

export interface NormalDealDate {
  label: string;
  dueAt: Date;
  completedAt: Date | null;
}

export interface NormalDeal {
  externalId: string;
  contactExternalId: string | null;
  kind: "listing" | "buyer_contract" | "seller_contract";
  status: "pre_listing" | "active" | "pending" | "closed" | "canceled";
  address: string | null;
  priceCents: number | null;
  closingDate: Date | null;
  dates: NormalDealDate[];
  raw: unknown;
}

export interface Page<T> {
  items: T[];
  // Pass back to get the next page. Null means done.
  cursor: string | null;
}

// What an adapter can do. The app hides features an adapter lacks.
export interface Capabilities {
  readContacts: boolean;
  readDeals: boolean;
  writeNotes: boolean;
  writeTasks: boolean;
  sendEmail: boolean;
  sendText: boolean;
  webhooks: boolean;
}

export interface CrmConnector {
  provider: Provider;
  capabilities: Capabilities;

  // Cheap call that proves the stored credentials still work.
  verify(): Promise<{ ok: true } | { ok: false; reason: string }>;

  // Reads. `since` limits the pull to records changed after that time.
  listContacts(opts: { since?: Date; cursor?: string }): Promise<Page<NormalContact>>;
  listDeals(opts: { since?: Date; cursor?: string }): Promise<Page<NormalDeal>>;

  // Writes. Present only when the matching capability is true.
  // Every write is called by the task runner, after approval if client-facing.
  addNote?(contactExternalId: string, body: string): Promise<{ externalId: string }>;
  addTask?(contactExternalId: string, title: string, dueAt: Date): Promise<{ externalId: string }>;
  sendEmail?(contactExternalId: string, subject: string, html: string): Promise<{ externalId: string }>;
  sendText?(contactExternalId: string, body: string): Promise<{ externalId: string }>;
}

// Beta launch targets. Read-only adapters deepen after launch.
export const LAUNCH_CAPABILITIES: Record<Provider, Capabilities> = {
  follow_up_boss: { readContacts: true, readDeals: true, writeNotes: true, writeTasks: true, sendEmail: false, sendText: false, webhooks: true },
  lofty:          { readContacts: true, readDeals: false, writeNotes: false, writeTasks: false, sendEmail: false, sendText: false, webhooks: false },
  sure_send:      { readContacts: true, readDeals: false, writeNotes: false, writeTasks: false, sendEmail: false, sendText: false, webhooks: false },
  gohighlevel:    { readContacts: true, readDeals: true, writeNotes: false, writeTasks: false, sendEmail: false, sendText: false, webhooks: false },
};
