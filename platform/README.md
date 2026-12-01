# Agent Platform (name pending)

Working home for the new product. It moves to its own repo later.

## What it is

A phone-first web app that runs a solo agent's business each day.
It sits on top of the CRM the agent already pays for.
Beta price: $59 a month. Target: first 100 users in 30 days.

## Decisions locked (2026-12-01)

| Topic | Decision |
|---|---|
| Buyer | Solo agent now. Team seats later. |
| Modules | AI task queue, Leads, Deals, Marketing. All four in beta. |
| Data | Sits on top of the agent's CRM. No built-in CRM. |
| CRMs | Follow Up Boss (two-way first). Lofty, Sure Send CRM, GoHighLevel (read-only first). |
| AI control | Low-risk tasks run alone. Anything a client sees needs approval. |
| Form | Web app, phone-first. Native apps at 1,000 users. |
| Brand | New and standalone. Company-neutral. Works for any agent at any brokerage. No brokerage name is built in. |

## How it fits together

```
 CRM (FUB, Lofty, Sure Send, GHL)
        |
   Connector layer      one contract, one adapter per CRM
        |
   Sync store           our copy of contacts, deals, events, per workspace
        |
   Rules engine         goes cold, deadline near, listing stale
        |
   Task queue           the product. Every module writes tasks here.
     /     \
 auto-run   needs approval
     \     /
   Action log           what ran, what was sent, who approved
```

The task queue is the core. Leads, Deals, and Marketing are three sources
of tasks plus three views of the same data.

## The four modules

1. **Task queue.** Each task has a type, a risk level, a draft, and a status.
   `risk = internal` runs alone (research, comps, notes, drafts).
   `risk = client_facing` waits for a tap (texts, emails, posts).
2. **Leads.** Ranked call list each morning. Rule: no contact in N days for
   the lead's stage. Output: who, why, and one next action.
3. **Deals.** Listings and contracts with dated deadlines. Rule: any deadline
   inside 48 hours with no done flag. Rule: listing with no showing in N days.
4. **Marketing.** Drafts for just-listed posts, seller updates, and market
   notes. All client-facing, so all need approval.

## Stack for the first 100 users

| Layer | Choice | Why |
|---|---|---|
| App | Next.js on Vercel | One codebase for site and app. No servers to manage. |
| Database | Postgres on Neon | Managed. Branches for safe testing. Scales up later. |
| Sign-in | Better Auth, email and password. Google later. | A proven library. Sign-in is not built by hand. |
| Billing | Stripe subscriptions | One plan, $59. |
| AI | Claude API | Drafts and research. Cost is tracked per workspace. |
| Jobs | Scheduled sync plus a job table in Postgres | Simple and good to about 1,000 users. |

## Safety rules, from day one

- Every row carries `workspace_id`. No query runs without it.
- CRM keys are encrypted at rest. They never reach the browser.
- Every outbound message is logged with who approved it.
- AI spend has a monthly cap per workspace.
- A failed sync shows the last good data with a timestamp. Never a blank screen.
- Texting and email follow consent law (TCPA, CAN-SPAM). Sends go through the
  agent's own CRM or number, so their opt-outs apply.

## Scale path

| Stage | What changes |
|---|---|
| 100 | One app, one database, in-database job queue. |
| 1,000 | Dedicated job workers. Read copy of the database. Native phone apps. Support desk. Team seats. |
| 100,000 | Database split by workspace. Queue service. AI cost controls per plan. SOC 2 audit. Status page and on-call. |

Nothing in the 100-user build blocks the later stages. The two choices that
protect that are `workspace_id` on every row and the connector contract.

## 30-day plan

| Week | Ships |
|---|---|
| 1 | Sign-in, billing, workspace, Follow Up Boss connect and first sync. |
| 2 | Rules engine, task queue, Today and Leads screens. |
| 3 | Deals and Marketing screens. AI drafts with the approval flow. |
| 4 | Read-only Lofty, Sure Send, GoHighLevel. Public site. Beta invites. |

## Files

- `db/schema.sql`: the app's database tables.
- `web/`: the app (Next.js).
- `web/src/lib/connectors/contract.ts`: the contract every CRM adapter must meet.
- `web/src/lib/connectors/follow-up-boss.ts`: the first adapter.
- `web/src/lib/sync.ts`: pulls a CRM into our tables.
- `web/src/lib/billing.ts`: applies Stripe events.
- `web/scripts/test-week1.mts`: the week 1 checks.

## Run it

```
cd web
cp env.example .env.local    # then fill it in
npm install
npm run migrate              # creates app tables and sign-in tables
npm run dev
npm test                     # needs DATABASE_URL and BETTER_AUTH_SECRET set
```

The sync endpoint is `GET /api/cron/sync` with `Authorization: Bearer <CRON_SECRET>`.
Point a scheduler at it every 2 hours.

## Week 1 status (2026-12-01)

Built and tested locally:

- Sign-up and sign-in (Better Auth, email and password). Each sign-up gets its own workspace.
- Follow Up Boss connect, key check, encrypted key storage, full sync of people and deals.
- Today, Leads, CRM, and Billing screens.
- Stripe checkout route and webhook handler.

Not yet proven:

- Follow Up Boss was tested against a fake server, not a live account. Field names follow
  their public API and need one live check.
- Stripe was tested with signed test events, not a real Stripe account.
- Nothing is deployed. No hosted database exists yet.
- Google sign-in, password reset email, and the scheduler entry are not set up.
- Sync is a full pull each time. Good for beta size. Needs a changed-since pull before 1,000 users.

## Product structure

The dashboard, cut down to what a real estate agent uses. Built items are marked.

| Area | What it holds | Status |
|---|---|---|
| Top bar | Product name, alerts, Edit layout, menu | Edit layout built |
| Menu: Credits | Balance, usage, top up | Balance and usage built |
| Menu: Plan | Plan and billing | Built, Stripe not live |
| Menu: Account | Profile, CRM connection | CRM connection built |
| Menu: Team | Seats for an assistant or team | Later |
| Status | Auto Mode with a time limit | Built |
| Status | Night task: one job queued for overnight | Next |
| Pipeline | Contacts, open deals, deadlines in 48 hours | Built |
| Tasks | Call list, deadline checks, drafts to approve | Calls and deadlines built |
| Listings and deals | Active listings, contracts, dates | Data syncs, screen next |
| Documents | Seller updates, market notes, offer summaries | Next |
| Marketing | Email, Facebook, Instagram, LinkedIn, Google Business | Next, one switch each |
| Assistant | Ask a question about your own business | Later |

Left out on purpose: site hosting controls, traffic stats, cold outreach to strangers,
paid ads, and a shared sending address. An agent sends from their own CRM, email,
and social accounts, so their name and their opt-outs always apply.

## Week 2 status (2026-12-01)

Built and tested locally:

- Rules: a lead goes cold after 7 days with no contact. A deal date inside 48 hours raises a check.
- Task queue on Today, with run and dismiss.
- Credits: 60 a month on the beta plan. One credit per task run. Refill on each paid month.
- Auto Mode: runs call reminders into the CRM for 1 to 24 hours. It can never send anything a client sees.
- Edit dashboard: show, hide, and reorder the Today blocks.

The credit count, the 7 days, and the 25-calls-a-day cap are starting values. Change them in
`web/src/lib/plans.ts` and `web/src/lib/queue.ts`.

## Open items

- Product name.
- Test logins for Lofty, Sure Send CRM, and GoHighLevel.
- Which AI drafts need a brokerage disclaimer by state.
