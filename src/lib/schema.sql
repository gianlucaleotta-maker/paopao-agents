-- ════════════════════════════════════════════════════════════
--  Pào Pào Kombucha — Schema CRM / Sales Pipeline
-- ════════════════════════════════════════════════════════════

-- LEADS: locali trovati da HUNTER
create table if not exists leads (
  id            uuid primary key default gen_random_uuid(),
  channel       text not null default 'b2b',   -- 'b2b' (pub/bar) | 'd2c'
  name          text not null,
  category      text,                           -- pub, bar, bistrot, ristorante...
  address       text,
  city          text,
  lat           double precision,
  lng           double precision,
  phone         text,
  email         text,
  whatsapp      text,
  website       text,
  rating        numeric,
  fit_score     int default 0,                  -- 0-100 calcolato da HUNTER
  fit_reasons   jsonb default '[]',
  source        text,                           -- google_places | osm | manual
  external_id   text,                           -- id sorgente per dedup
  status        text not null default 'new',    -- new|contacted|replied|qualified|won|lost|nurture
  zip           text,
  shopify_company_id   text,                    -- gid Company B2B (se promosso)
  shopify_location_id  text,                    -- gid CompanyLocation
  created_at    timestamptz default now(),
  updated_at    timestamptz default now(),
  unique (source, external_id)
);

-- CONVERSATIONS: ogni messaggio in/out gestito da CLOSER
create table if not exists conversations (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid references leads(id) on delete cascade,
  medium      text not null,                    -- email | whatsapp
  direction   text not null,                    -- out | in
  body        text,
  meta        jsonb default '{}',
  created_at  timestamptz default now()
);

-- ORDERS: draft order Shopify creati da FULFILLER
create table if not exists orders (
  id                uuid primary key default gen_random_uuid(),
  lead_id           uuid references leads(id) on delete set null,
  shopify_draft_id  text,
  order_mode        text default 'draft',          -- 'b2b_native' | 'draft'
  cases             int not null,
  total_eur         numeric,
  invoice_url       text,
  status            text not null default 'draft', -- draft|sent|paid|reorder_due
  next_reorder_at   timestamptz,
  created_at        timestamptz default now()
);

-- TASKS: coda di azioni per l'orchestratore / approvazioni umane
create table if not exists tasks (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid references leads(id) on delete cascade,
  type        text not null,                    -- send_outreach|followup|needs_human|create_order
  payload     jsonb default '{}',
  status      text not null default 'pending',  -- pending|done|skipped
  run_after   timestamptz default now(),
  created_at  timestamptz default now()
);

create index if not exists idx_leads_status on leads(status);
create index if not exists idx_leads_score  on leads(fit_score desc);
create index if not exists idx_tasks_pending on tasks(status, run_after);
