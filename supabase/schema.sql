-- Rent Management System - Supabase schema
-- Run this file once in your Supabase project's SQL Editor.
-- Requires PostgreSQL 15+ (Supabase default) for security_invoker views.

create extension if not exists pgcrypto;

-- ============================================================
-- Helper: is the current user a super admin?
-- Security definer so it bypasses RLS on owners when checking role_id.
-- ============================================================
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.owners
    where id = auth.uid() and role_id = 1
  );
$$;

-- ============================================================
-- Lookup tables (read-only via the app)
-- ============================================================
create table if not exists public.roles (
  id   serial primary key,
  name text not null unique
);

insert into public.roles (id, name) values
  (1, 'super_admin'),
  (2, 'owner')
on conflict (id) do nothing;

create table if not exists public.account_status (
  id   serial primary key,
  name text not null unique
);

insert into public.account_status (id, name) values
  (1, 'pending_verification'),
  (2, 'active'),
  (3, 'hold'),
  (4, 'terminated')
on conflict (id) do nothing;

create table if not exists public.rental_status (
  id    serial primary key,
  name  text not null unique,
  label text not null,
  bg    text,
  color text
);

insert into public.rental_status (id, name, label, bg, color) values
  (1, 'active',  'Active',  '#dcfce7', '#166534'),
  (2, 'closed',  'Closed',  '#fee2e2', '#991b1b'),
  (3, 'pending', 'Pending', '#fef9c3', '#854d0e')
on conflict (id) do nothing;

create table if not exists public.property_types (
  id   serial primary key,
  name text not null unique
);

insert into public.property_types (id, name) values
  (1, 'apartment'),
  (2, 'cottage')
on conflict (id) do nothing;

create table if not exists public.room_types (
  id   serial primary key,
  name text not null unique
);

insert into public.room_types (name) values
  ('bedroom'), ('bathroom'), ('drawing_room'), ('dining_room'),
  ('kitchen'), ('balcony'), ('store_room'), ('study_room'),
  ('servant_room'), ('garage')
on conflict (name) do nothing;

create table if not exists public.facilities (
  id   serial primary key,
  name text not null unique
);

insert into public.facilities (name) values
  ('water'), ('electricity'), ('wifi'), ('parking'), ('gas'), ('mill')
on conflict (name) do nothing;

-- ============================================================
-- owners  (1:1 with auth.users, created by trigger)
-- ============================================================
create table if not exists public.owners (
  id               uuid primary key references auth.users (id) on delete cascade,
  full_name        text not null default '',
  email            text not null,
  phone_number     text,
  role_id          int not null default 2 references public.roles (id),
  status_id        int not null default 1 references public.account_status (id),
  approved_at      timestamptz,
  approved_by      uuid references public.owners (id),
  held_reason      text,
  terminated_reason text,
  created_at       timestamptz not null default now()
);

create index if not exists owners_email_idx on public.owners (email);
create index if not exists owners_status_idx on public.owners (status_id);

-- ============================================================
-- properties / apartment / cottage
-- ============================================================
create table if not exists public.properties (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.owners (id) on delete cascade,
  property_type_id int not null references public.property_types (id),
  name             text not null,
  address          text,
  city             text,
  created_at       timestamptz not null default now()
);

create index if not exists properties_owner_idx on public.properties (owner_id);

create table if not exists public.apartment_details (
  id               uuid primary key default gen_random_uuid(),
  property_id      uuid not null unique references public.properties (id) on delete cascade,
  area_sqft        numeric,
  monthly_rent     numeric,
  security_deposit numeric
);

create table if not exists public.apartment_rooms (
  id           uuid primary key default gen_random_uuid(),
  property_id  uuid not null references public.properties (id) on delete cascade,
  room_type_id int not null references public.room_types (id),
  count        int not null default 0
);

create index if not exists apartment_rooms_property_idx on public.apartment_rooms (property_id);

create table if not exists public.cottage_rooms (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties (id) on delete cascade,
  room_number   text not null,
  seat_capacity int not null default 0,
  seat_cost     numeric not null default 0,
  is_occupied   boolean not null default false
);

create index if not exists cottage_rooms_property_idx on public.cottage_rooms (property_id);

create table if not exists public.property_facilities (
  id           uuid primary key default gen_random_uuid(),
  property_id  uuid not null references public.properties (id) on delete cascade,
  facility_id  int not null references public.facilities (id),
  is_included  boolean not null default true
);

create index if not exists property_facilities_property_idx on public.property_facilities (property_id);

-- ============================================================
-- tenants
-- ============================================================
create table if not exists public.tenants (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references public.owners (id) on delete cascade,
  full_name    text not null,
  phone_number text not null unique,
  email        text,
  nid_number   text,
  created_at   timestamptz not null default now()
);

create index if not exists tenants_owner_idx on public.tenants (owner_id);

-- ============================================================
-- rentals (either a property OR a cottage room, never both)
-- ============================================================
create table if not exists public.rentals (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants (id) on delete cascade,
  property_id      uuid references public.properties (id) on delete set null,
  cottage_room_id  uuid references public.cottage_rooms (id) on delete set null,
  seats_booked     int not null default 1,
  monthly_rent     numeric not null default 0,
  start_date       date not null,
  end_date         date,
  due_day_of_month int not null default 1,
  status_id        int not null default 1 references public.rental_status (id),
  created_at       timestamptz not null default now(),
  constraint rentals_one_target_check check (
    (property_id is not null)::int + (cottage_room_id is not null)::int = 1
  )
);

create index if not exists rentals_tenant_idx on public.rentals (tenant_id);
create index if not exists rentals_property_idx on public.rentals (property_id);
create index if not exists rentals_cottage_room_idx on public.rentals (cottage_room_id);
create index if not exists rentals_status_idx on public.rentals (status_id);

-- ============================================================
-- invoices / payments
-- ============================================================
create table if not exists public.invoices (
  id           uuid primary key default gen_random_uuid(),
  rental_id    uuid not null references public.rentals (id) on delete cascade,
  period_start date not null,
  period_end   date not null,
  due_date     date not null,
  amount_due   numeric not null default 0,
  is_paid      boolean not null default false,
  created_at   timestamptz not null default now()
);

create index if not exists invoices_rental_idx on public.invoices (rental_id);
create index if not exists invoices_due_idx on public.invoices (due_date);
create index if not exists invoices_unpaid_idx on public.invoices (is_paid) where is_paid = false;

create table if not exists public.payments (
  id             uuid primary key default gen_random_uuid(),
  invoice_id     uuid not null references public.invoices (id) on delete cascade,
  amount_paid    numeric not null default 0,
  payment_method text not null default 'cash',
  paid_at        timestamptz not null default now(),
  note           text,
  constraint payments_method_check check (payment_method in ('cash', 'bank', 'mobile_banking', 'card'))
);

create index if not exists payments_invoice_idx on public.payments (invoice_id);

-- ============================================================
-- messages
-- ============================================================
create table if not exists public.message_templates (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references public.owners (id) on delete cascade,
  template_type text not null default 'custom',
  content       text not null default '',
  created_at    timestamptz not null default now(),
  constraint message_templates_type_check check (template_type in ('reminder', 'invoice', 'overdue', 'welcome', 'custom'))
);

create index if not exists message_templates_owner_idx on public.message_templates (owner_id);

create table if not exists public.message_logs (
  id               uuid primary key default gen_random_uuid(),
  rental_id        uuid references public.rentals (id) on delete set null,
  invoice_id       uuid references public.invoices (id) on delete set null,
  template_id      uuid references public.message_templates (id) on delete set null,
  channel          text not null default 'whatsapp',
  recipient_phone  text,
  final_message    text,
  status           text not null default 'sent',
  sent_at          timestamptz not null default now(),
  constraint message_logs_channel_check check (channel in ('whatsapp', 'sms')),
  constraint message_logs_status_check check (status in ('sent', 'pending', 'failed'))
);

create index if not exists message_logs_rental_idx on public.message_logs (rental_id);
create index if not exists message_logs_invoice_idx on public.message_logs (invoice_id);
create index if not exists message_logs_sent_idx on public.message_logs (sent_at desc);

-- ============================================================
-- admin audit trail
-- ============================================================
create table if not exists public.admin_action_logs (
  id              uuid primary key default gen_random_uuid(),
  admin_id        uuid not null references public.owners (id) on delete cascade,
  target_owner_id uuid not null references public.owners (id) on delete cascade,
  action          text not null,
  reason          text,
  created_at      timestamptz not null default now(),
  constraint admin_action_logs_action_check check (action in ('activated', 'held', 'terminated'))
);

create index if not exists admin_action_logs_admin_idx on public.admin_action_logs (admin_id);
create index if not exists admin_action_logs_target_idx on public.admin_action_logs (target_owner_id);

-- ============================================================
-- overdue_invoices view
-- days_overdue = today minus due_date for unpaid, past-due invoices
-- ============================================================
create or replace view public.overdue_invoices
with (security_invoker = on)
as
select
  i.id                                     as invoice_id,
  i.rental_id                              as rental_id,
  i.amount_due                             as amount_due,
  i.due_date                               as due_date,
  (now()::date - i.due_date)               as days_overdue,
  t.full_name                              as tenant_name,
  t.phone_number                           as phone_number,
  coalesce(p.name, crp.name)               as property_name
from public.invoices i
join public.rentals r      on r.id = i.rental_id
join public.tenants t      on t.id = r.tenant_id
left join public.properties p      on p.id = r.property_id
left join public.cottage_rooms cr  on cr.id = r.cottage_room_id
left join public.properties crp    on crp.id = cr.property_id
where i.is_paid = false
  and i.due_date < now()::date;

-- ============================================================
-- Auth trigger: create owner profile on signup
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.owners (id, email, full_name, phone_number, role_id, status_id)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone_number', null),
    2,  -- owner
    1   -- pending_verification
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- Auth trigger: auto-activate owner on email confirmation
-- ============================================================
create or replace function public.activate_owner_on_email_confirmation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    update public.owners
    set status_id = 2
    where id = new.id and status_id = 1;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute function public.activate_owner_on_email_confirmation();

-- ============================================================
-- Row Level Security
-- ============================================================
alter table public.owners              enable row level security;
alter table public.roles               enable row level security;
alter table public.account_status      enable row level security;
alter table public.rental_status       enable row level security;
alter table public.property_types      enable row level security;
alter table public.room_types          enable row level security;
alter table public.facilities          enable row level security;
alter table public.properties          enable row level security;
alter table public.apartment_details   enable row level security;
alter table public.apartment_rooms     enable row level security;
alter table public.cottage_rooms       enable row level security;
alter table public.property_facilities enable row level security;
alter table public.tenants             enable row level security;
alter table public.rentals             enable row level security;
alter table public.invoices            enable row level security;
alter table public.payments            enable row level security;
alter table public.message_templates   enable row level security;
alter table public.message_logs        enable row level security;
alter table public.admin_action_logs   enable row level security;

-- Lookup tables: any authenticated user may read
create policy "lookup_read_roles" on public.roles
  for select to authenticated using (true);
create policy "lookup_read_account_status" on public.account_status
  for select to authenticated using (true);
create policy "lookup_read_rental_status" on public.rental_status
  for select to authenticated using (true);
create policy "lookup_read_property_types" on public.property_types
  for select to authenticated using (true);
create policy "lookup_read_room_types" on public.room_types
  for select to authenticated using (true);
create policy "lookup_read_facilities" on public.facilities
  for select to authenticated using (true);

-- owners
create policy "owners_select_own_or_admin" on public.owners
  for select to authenticated
  using (auth.uid() = id or public.is_super_admin());
create policy "owners_update_own_or_admin" on public.owners
  for update to authenticated
  using (auth.uid() = id or public.is_super_admin())
  with check (auth.uid() = id or public.is_super_admin());

-- properties
create policy "properties_all_owner" on public.properties
  for all to authenticated
  using (owner_id = auth.uid() or public.is_super_admin())
  with check (owner_id = auth.uid() or public.is_super_admin());

-- apartment_details / apartment_rooms / cottage_rooms / property_facilities
create policy "apartment_details_all_owner" on public.apartment_details
  for all to authenticated
  using (exists (select 1 from public.properties p where p.id = apartment_details.property_id and (p.owner_id = auth.uid() or public.is_super_admin())))
  with check (exists (select 1 from public.properties p where p.id = apartment_details.property_id and (p.owner_id = auth.uid() or public.is_super_admin())));

create policy "apartment_rooms_all_owner" on public.apartment_rooms
  for all to authenticated
  using (exists (select 1 from public.properties p where p.id = apartment_rooms.property_id and (p.owner_id = auth.uid() or public.is_super_admin())))
  with check (exists (select 1 from public.properties p where p.id = apartment_rooms.property_id and (p.owner_id = auth.uid() or public.is_super_admin())));

create policy "cottage_rooms_all_owner" on public.cottage_rooms
  for all to authenticated
  using (exists (select 1 from public.properties p where p.id = cottage_rooms.property_id and (p.owner_id = auth.uid() or public.is_super_admin())))
  with check (exists (select 1 from public.properties p where p.id = cottage_rooms.property_id and (p.owner_id = auth.uid() or public.is_super_admin())));

create policy "property_facilities_all_owner" on public.property_facilities
  for all to authenticated
  using (exists (select 1 from public.properties p where p.id = property_facilities.property_id and (p.owner_id = auth.uid() or public.is_super_admin())))
  with check (exists (select 1 from public.properties p where p.id = property_facilities.property_id and (p.owner_id = auth.uid() or public.is_super_admin())));

-- tenants
create policy "tenants_all_owner" on public.tenants
  for all to authenticated
  using (owner_id = auth.uid() or public.is_super_admin())
  with check (owner_id = auth.uid() or public.is_super_admin());

-- rentals: accessible if the linked property / cottage room / tenant belongs to the user
create policy "rentals_all_owner" on public.rentals
  for all to authenticated
  using (
    exists (select 1 from public.properties p where p.id = rentals.property_id and (p.owner_id = auth.uid() or public.is_super_admin()))
    or exists (select 1 from public.cottage_rooms cr join public.properties p on p.id = cr.property_id
               where cr.id = rentals.cottage_room_id and (p.owner_id = auth.uid() or public.is_super_admin()))
    or exists (select 1 from public.tenants t where t.id = rentals.tenant_id and (t.owner_id = auth.uid() or public.is_super_admin()))
  )
  with check (
    exists (select 1 from public.properties p where p.id = rentals.property_id and (p.owner_id = auth.uid() or public.is_super_admin()))
    or exists (select 1 from public.cottage_rooms cr join public.properties p on p.id = cr.property_id
               where cr.id = rentals.cottage_room_id and (p.owner_id = auth.uid() or public.is_super_admin()))
    or exists (select 1 from public.tenants t where t.id = rentals.tenant_id and (t.owner_id = auth.uid() or public.is_super_admin()))
  );

-- invoices: accessible through the linked rental (cascades via rentals RLS)
create policy "invoices_all_owner" on public.invoices
  for all to authenticated
  using (exists (select 1 from public.rentals r where r.id = invoices.rental_id) or public.is_super_admin())
  with check (exists (select 1 from public.rentals r where r.id = invoices.rental_id) or public.is_super_admin());

-- payments: accessible through the linked invoice (cascades via invoices RLS)
create policy "payments_all_owner" on public.payments
  for all to authenticated
  using (exists (select 1 from public.invoices i where i.id = payments.invoice_id) or public.is_super_admin())
  with check (exists (select 1 from public.invoices i where i.id = payments.invoice_id) or public.is_super_admin());

-- message_templates
create policy "message_templates_all_owner" on public.message_templates
  for all to authenticated
  using (owner_id = auth.uid() or public.is_super_admin())
  with check (owner_id = auth.uid() or public.is_super_admin());

-- message_logs: accessible through any linked rental / invoice / template
create policy "message_logs_all_owner" on public.message_logs
  for all to authenticated
  using (
    exists (select 1 from public.rentals r where r.id = message_logs.rental_id)
    or exists (select 1 from public.invoices i where i.id = message_logs.invoice_id)
    or exists (select 1 from public.message_templates t where t.id = message_logs.template_id)
    or public.is_super_admin()
  )
  with check (
    exists (select 1 from public.rentals r where r.id = message_logs.rental_id)
    or exists (select 1 from public.invoices i where i.id = message_logs.invoice_id)
    or exists (select 1 from public.message_templates t where t.id = message_logs.template_id)
    or public.is_super_admin()
  );

-- admin_action_logs: written by / visible to the acting admin
create policy "admin_action_logs_all_admin" on public.admin_action_logs
  for all to authenticated
  using (admin_id = auth.uid() or public.is_super_admin())
  with check (admin_id = auth.uid() or public.is_super_admin());
