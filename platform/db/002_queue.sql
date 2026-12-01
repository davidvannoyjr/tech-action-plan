-- Credits, Auto Mode, and dashboard layout.

alter table workspaces
  add column if not exists credits_balance integer not null default 60,
  add column if not exists auto_mode_until timestamptz;

-- Every credit added or spent. The balance on workspaces is the running total.
create table if not exists credit_ledger (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  delta         integer not null,
  reason        text not null,
  task_id       uuid references tasks(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists credit_ledger_ws on credit_ledger (workspace_id, created_at desc);

-- Which blocks show on the Today screen, and in what order.
create table if not exists dashboard_widgets (
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  widget_key    text not null,
  enabled       boolean not null default true,
  position      integer not null,
  primary key (workspace_id, widget_key)
);

-- One row per deadline per deal, so marking it done survives the next sync.
create unique index if not exists deal_dates_deal_label on deal_dates (deal_id, label);
