-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0001 · Esquema base
-- Multi-tenant: cada organización (empresa cliente) está aislada.
-- Toda tabla de cliente lleva organization_id y claves foráneas
-- compuestas (id, organization_id) para que un registro nunca pueda
-- apuntar a datos de otra organización.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists unaccent with schema extensions;

create schema if not exists private;

-- ─── ENUMS ──────────────────────────────────────────────────────────
create type public.org_status          as enum ('active', 'suspended');
create type public.user_status         as enum ('active', 'inactive', 'invited');
create type public.invitation_status   as enum ('pending', 'accepted', 'revoked', 'expired');
create type public.lifecycle_status    as enum ('draft', 'active', 'archived');
create type public.attribute_type      as enum ('text', 'text_multiline', 'integer', 'decimal', 'boolean', 'date', 'select', 'multiselect', 'url');
create type public.attribute_level     as enum ('product', 'sku', 'inheritable');
create type public.product_status      as enum ('draft', 'published', 'incomplete');
create type public.channel_type        as enum ('ecommerce', 'marketplace', 'erp', 'print', 'gdsn', 'b2b', 'app', 'social', 'other');
create type public.channel_status      as enum ('connected', 'pending', 'error', 'disabled');
create type public.publish_status      as enum ('pending', 'published', 'error', 'unpublished');
create type public.asset_type          as enum ('image', 'video', 'pdf', 'doc');
create type public.workflow_status     as enum ('pending', 'in_progress', 'approved', 'rejected', 'blocked');
create type public.workflow_priority   as enum ('low', 'normal', 'high');
create type public.workflow_action     as enum ('create', 'approve', 'reject', 'comment', 'reassign', 'block', 'unblock');
create type public.io_type             as enum ('import', 'export', 'template');
create type public.io_status           as enum ('processing', 'completed', 'completed_with_errors', 'failed');
create type public.compliance_check    as enum ('fields', 'banned_terms', 'manual');
create type public.billing_interval    as enum ('month', 'year');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'canceled', 'unpaid');
create type public.invoice_status      as enum ('draft', 'open', 'paid', 'void', 'uncollectible');

-- ─── PLATAFORMA (owner / superadmin) ────────────────────────────────
create table public.plans (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,
  name            text not null,
  description     text,
  price_cents     integer not null default 0 check (price_cents >= 0),
  currency        text not null default 'EUR',
  interval        public.billing_interval not null default 'month',
  max_users       integer,            -- null = ilimitado
  max_products    integer,
  max_storage_mb  integer,
  trial_days      integer not null default 0,
  features        jsonb not null default '{}'::jsonb,
  stripe_price_id text,
  is_active       boolean not null default true,
  is_default      boolean not null default false,
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index plans_single_default on public.plans (is_default) where is_default;

create table public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ─── ORGANIZACIONES / USUARIOS / ROLES ──────────────────────────────
create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  slug       text not null unique,
  status     public.org_status not null default 'active',
  locales    text[] not null default '{ES}',
  settings   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null unique references public.organizations (id) on delete cascade,
  plan_id                uuid not null references public.plans (id),
  status                 public.subscription_status not null default 'trialing',
  trial_ends_at          timestamptz,
  current_period_start   timestamptz,
  current_period_end     timestamptz,
  cancel_at_period_end   boolean not null default false,
  stripe_customer_id     text,
  stripe_subscription_id text unique,
  notes                  text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create table public.invoices (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  subscription_id    uuid references public.subscriptions (id) on delete set null,
  number             text,
  amount_cents       integer not null default 0,
  currency           text not null default 'EUR',
  status             public.invoice_status not null default 'draft',
  issued_at          timestamptz,
  due_at             timestamptz,
  paid_at            timestamptz,
  stripe_invoice_id  text unique,
  hosted_invoice_url text,
  pdf_url            text,
  created_at         timestamptz not null default now()
);
create index on public.invoices (organization_id, issued_at desc);

-- Roles: organization_id null = rol de sistema (común a todos los clientes)
create table public.roles (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  name            text not null,
  description     text,
  -- { "<modulo>": "none" | "read" | "write" }
  permissions     jsonb not null default '{}'::jsonb,
  is_system       boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((is_system and organization_id is null) or (not is_system and organization_id is not null))
);
create unique index roles_unique_name on public.roles (coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table public.users (
  id              uuid primary key references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  role_id         uuid not null references public.roles (id),
  email           text not null,
  full_name       text,
  locales         text[] not null default '{ES}',
  status          public.user_status not null default 'active',
  last_access_at  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, organization_id)
);
create index on public.users (organization_id);

create table public.invitations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email           text not null,
  role_id         uuid not null references public.roles (id),
  full_name       text,
  invited_by      uuid references auth.users (id) on delete set null,
  status          public.invitation_status not null default 'pending',
  expires_at      timestamptz not null default now() + interval '7 days',
  created_at      timestamptz not null default now()
);
create unique index invitations_pending_email on public.invitations (lower(email)) where status = 'pending';

-- ─── ATRIBUTOS ──────────────────────────────────────────────────────
create table public.attribute_groups (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null,
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)
);

create table public.attributes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  group_id        uuid,
  code            text not null check (code ~ '^[a-z0-9_]+$'),
  name            text not null,
  description     text,
  type            public.attribute_type not null default 'text',
  level           public.attribute_level not null default 'product',
  status          public.lifecycle_status not null default 'active',
  is_required     boolean not null default false,
  is_filterable   boolean not null default false,
  is_pdp_visible  boolean not null default true,
  is_exportable   boolean not null default true,
  is_localizable  boolean not null default false,
  all_channels    boolean not null default true,
  options         jsonb not null default '[]'::jsonb,   -- para select / multiselect
  regulation      text,                                 -- p. ej. 'Reg. 1007/2011'
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, code),
  unique (id, organization_id),
  foreign key (group_id, organization_id) references public.attribute_groups (id, organization_id) on delete set null (group_id)
);

-- ─── CATEGORÍAS ─────────────────────────────────────────────────────
create table public.category_trees (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null,
  created_at      timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)
);

create table public.categories (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  tree_id         uuid not null,
  parent_id       uuid,
  code            text not null,
  name            text not null,
  description     text,
  level           integer not null default 1,
  status          public.lifecycle_status not null default 'active',
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, code),
  unique (id, organization_id),
  foreign key (tree_id, organization_id) references public.category_trees (id, organization_id) on delete cascade,
  foreign key (parent_id, organization_id) references public.categories (id, organization_id) on delete restrict
);

-- ─── CANALES ────────────────────────────────────────────────────────
create table public.channels (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null,
  type            public.channel_type not null default 'other',
  connector       text,
  endpoint_url    text,
  locales         text[] not null default '{ES}',
  status          public.channel_status not null default 'pending',
  last_sync_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)
);

create table public.attribute_channels (
  attribute_id    uuid not null,
  channel_id      uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  primary key (attribute_id, channel_id),
  foreign key (attribute_id, organization_id) references public.attributes (id, organization_id) on delete cascade,
  foreign key (channel_id, organization_id) references public.channels (id, organization_id) on delete cascade
);

-- ─── PRODUCTOS ──────────────────────────────────────────────────────
create table public.products (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  sku                text not null check (length(trim(sku)) > 0),
  name               text not null,
  category_id        uuid,
  status             public.product_status not null default 'draft',
  completeness_score numeric(5,2) not null default 0,
  created_by         uuid references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (organization_id, sku),
  unique (id, organization_id),
  foreign key (category_id, organization_id) references public.categories (id, organization_id) on delete set null (category_id)
);
create index on public.products (organization_id, status);
create index on public.products (category_id);

create table public.product_attributes (
  product_id      uuid not null,
  attribute_id    uuid not null,
  locale          text not null default '',   -- '' para atributos no traducibles
  organization_id uuid not null references public.organizations (id) on delete cascade,
  value           jsonb,
  updated_by      uuid references auth.users (id) on delete set null,
  updated_at      timestamptz not null default now(),
  primary key (product_id, attribute_id, locale),
  foreign key (product_id, organization_id) references public.products (id, organization_id) on delete cascade,
  foreign key (attribute_id, organization_id) references public.attributes (id, organization_id) on delete cascade
);
create index on public.product_attributes (attribute_id);

create table public.product_channel_publish (
  product_id      uuid not null,
  channel_id      uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  status          public.publish_status not null default 'pending',
  published_at    timestamptz,
  error_message   text,
  updated_at      timestamptz not null default now(),
  primary key (product_id, channel_id),
  foreign key (product_id, organization_id) references public.products (id, organization_id) on delete cascade,
  foreign key (channel_id, organization_id) references public.channels (id, organization_id) on delete cascade
);

-- ─── DAM ────────────────────────────────────────────────────────────
create table public.assets (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  product_id      uuid,
  file_name       text not null,
  file_path       text not null unique,   -- ruta dentro del bucket privado "assets"
  file_type       public.asset_type not null,
  mime_type       text,
  size_bytes      bigint,
  alt_text        text,
  is_main         boolean not null default false,
  sort_order      integer not null default 0,
  metadata        jsonb not null default '{}'::jsonb,
  uploaded_by     uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  foreign key (product_id, organization_id) references public.products (id, organization_id) on delete set null (product_id)
);
create index on public.assets (organization_id, product_id);

-- ─── WORKFLOWS ──────────────────────────────────────────────────────
create table public.workflows (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null,
  description     text,
  product_id      uuid,
  assigned_to     uuid,
  status          public.workflow_status not null default 'pending',
  current_stage   text,
  priority        public.workflow_priority not null default 'normal',
  due_date        date,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (product_id, organization_id) references public.products (id, organization_id) on delete cascade,
  foreign key (assigned_to, organization_id) references public.users (id, organization_id) on delete set null (assigned_to)
);
create index on public.workflows (organization_id, status);

create table public.workflow_events (
  id              uuid primary key default gen_random_uuid(),
  workflow_id     uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid references auth.users (id) on delete set null,
  action          public.workflow_action not null,
  comment         text,
  created_at      timestamptz not null default now(),
  foreign key (workflow_id, organization_id) references public.workflows (id, organization_id) on delete cascade
);

-- ─── IMPORT / EXPORT ────────────────────────────────────────────────
create table public.import_export_logs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  type            public.io_type not null,
  entity          text not null default 'products',
  status          public.io_status not null default 'processing',
  file_name       text,
  rows_processed  integer not null default 0,
  rows_ok         integer not null default 0,
  rows_error      integer not null default 0,
  errors          jsonb not null default '[]'::jsonb,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now()
);
create index on public.import_export_logs (organization_id, created_at desc);

-- ─── COMPLIANCE ─────────────────────────────────────────────────────
-- organization_id null = regulación de sistema (UE), común a todos.
create table public.compliance_regulations (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid references public.organizations (id) on delete cascade,
  code                  text not null,
  name                  text not null,
  description           text,
  icon                  text,
  color                 text,
  deadline_label        text,
  check_type            public.compliance_check not null default 'fields',
  required_attributes   text[] not null default '{}',   -- códigos de atributo
  recommended_attributes text[] not null default '{}',
  banned_terms          text[] not null default '{}',
  is_active             boolean not null default true,
  sort_order            integer not null default 0,
  created_at            timestamptz not null default now()
);
create unique index compliance_regulations_code on public.compliance_regulations (coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create table public.product_compliance (
  product_id      uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  score           integer not null default 100,
  is_publishable  boolean not null default true,
  issues          jsonb not null default '[]'::jsonb,
  evaluated_at    timestamptz not null default now(),
  foreign key (product_id, organization_id) references public.products (id, organization_id) on delete cascade
);

-- ─── ACTIVIDAD Y AUDITORÍA ──────────────────────────────────────────
create table public.activity_log (
  id              bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid references auth.users (id) on delete set null,
  module          text not null,
  action          text not null,       -- created | updated | deleted | ...
  entity_id       text,
  message         text not null,
  created_at      timestamptz not null default now()
);
create index on public.activity_log (organization_id, created_at desc);

create table public.admin_audit_log (
  id              bigint generated always as identity primary key,
  admin_id        uuid references auth.users (id) on delete set null,
  organization_id uuid references public.organizations (id) on delete set null,
  action          text not null,       -- view_workspace | update_subscription | ...
  details         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index on public.admin_audit_log (organization_id, created_at desc);
