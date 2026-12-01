-- First tables for the beta. Postgres.
-- Rule: every table below workspaces carries workspace_id.

create extension if not exists pgcrypto;

create table workspaces (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  plan          text not null default 'beta_solo',
  stripe_customer_id text,
  subscription_status text not null default 'trialing',
  ai_monthly_cap_cents integer not null default 1500,
  created_at    timestamptz not null default now()
);

-- One member per workspace in beta. Team seats add rows here later.
create table members (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  auth_user_id  text not null unique,
  email         text not null,
  full_name     text,
  role          text not null default 'owner' check (role in ('owner','agent','assistant')),
  timezone      text not null default 'America/Chicago',
  created_at    timestamptz not null default now()
);

create table crm_connections (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  provider      text not null check (provider in ('follow_up_boss','lofty','sure_send','gohighlevel')),
  access_mode   text not null default 'read' check (access_mode in ('read','read_write')),
  credentials_encrypted bytea not null,
  status        text not null default 'active' check (status in ('active','needs_reauth','paused')),
  last_sync_at  timestamptz,
  last_sync_error text,
  created_at    timestamptz not null default now(),
  unique (workspace_id, provider)
);

create table contacts (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  connection_id uuid not null references crm_connections(id) on delete cascade,
  external_id   text not null,
  full_name     text,
  email         text,
  phone         text,
  stage         text,
  stage_entered_at timestamptz,
  last_contact_at  timestamptz,
  source        text,
  raw           jsonb not null default '{}',
  synced_at     timestamptz not null default now(),
  unique (connection_id, external_id)
);
create index contacts_ws_stage on contacts (workspace_id, stage);
create index contacts_ws_last_contact on contacts (workspace_id, last_contact_at);

create table deals (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  connection_id uuid references crm_connections(id) on delete set null,
  external_id   text,
  contact_id    uuid references contacts(id) on delete set null,
  kind          text not null check (kind in ('listing','buyer_contract','seller_contract')),
  status        text not null default 'active' check (status in ('pre_listing','active','pending','closed','canceled')),
  address       text,
  price_cents   bigint,
  listed_at     date,
  closing_date  date,
  last_showing_at timestamptz,
  last_price_change_at timestamptz,
  raw           jsonb not null default '{}',
  created_at    timestamptz not null default now(),
  unique (connection_id, external_id)
);
create index deals_ws_status on deals (workspace_id, status);

create table deal_dates (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  deal_id       uuid not null references deals(id) on delete cascade,
  label         text not null,
  due_at        timestamptz not null,
  completed_at  timestamptz
);
create index deal_dates_open on deal_dates (workspace_id, due_at) where completed_at is null;

-- One row per rule per subject per day. The unique key stops double firing.
create table rule_firings (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  rule_id       text not null,
  subject_type  text not null check (subject_type in ('contact','deal')),
  subject_id    uuid not null,
  fired_on      date not null,
  breaks_at     timestamptz,
  action_required text,
  unique (workspace_id, rule_id, subject_id, fired_on)
);

-- The core of the product.
create table tasks (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  module        text not null check (module in ('leads','deals','marketing','general')),
  task_type     text not null,
  risk          text not null check (risk in ('internal','client_facing')),
  status        text not null default 'queued'
                check (status in ('queued','running','needs_approval','approved','sent','done','failed','dismissed')),
  title         text not null,
  summary       text,
  draft         jsonb,
  contact_id    uuid references contacts(id) on delete set null,
  deal_id       uuid references deals(id) on delete set null,
  rule_firing_id uuid references rule_firings(id) on delete set null,
  approved_by   uuid references members(id),
  approved_at   timestamptz,
  error         text,
  ai_cost_cents integer not null default 0,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz,
  -- A client-facing task can never be sent without an approver.
  check (risk = 'internal' or status not in ('approved','sent') or approved_by is not null)
);
create index tasks_ws_status on tasks (workspace_id, status, created_at desc);

-- Append-only record of anything that left the building.
create table action_log (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  task_id       uuid references tasks(id) on delete set null,
  channel       text not null check (channel in ('crm_note','crm_task','email','sms','social','internal')),
  target        text,
  payload       jsonb not null,
  approved_by   uuid references members(id),
  occurred_at   timestamptz not null default now()
);
create index action_log_ws_time on action_log (workspace_id, occurred_at desc);
