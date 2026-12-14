-- AWL Jobs: the sign-job CRM (system of record from Dec 2026; Notion is a read-only mirror)
create extension if not exists pgcrypto;

create table if not exists public.awl_jobs (
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
 name text not null check (length(trim(name)) between 1 and 120),      -- "599 Whitehall · Atlanta"
 business text, jurisdiction text, address text, parcel text, zoning text,
 permit_office text, permit_portal_url text,
 client_name text, client_phone text, client_email text,
 what_they_want text,
 sign_kind text,                                                        -- LED screen / channel letters / face swap …
 status text not null default 'Not Started' check (status in ('Not Started','In Progress','Awaiting Permit','Installation Scheduled','Completed')),
 stage_no int not null default 1 check (stage_no between 1 and 14),
 stage_name text not null default 'Intake',
 owner_now text not null default 'Claude' check (owner_now in ('Kusha','Claude','ChatGPT','Grok','Installer','Customer','Patrick')),
 next_action text,
 feasibility_verdict text check (feasibility_verdict is null or feasibility_verdict in ('Fits','Fits with changes','Does not fit')),
 installer_price numeric(12,2), total_cost numeric(12,2), deposit_amount numeric(12,2),
 deposit_paid boolean not null default false, deposit_paid_on date, payment_method text,
 balance_paid_on date,
 approval_email_date date,
 landlord_ok boolean not null default false,
 permit_status text not null default 'Not Started' check (permit_status in ('Not Required','Not Started','Not Submitted','Ready to Submit','Pending Approval','Approved','Denied','Revisions Needed')),
 permit_no text, permit_submitted_on date, permit_approved_on date,
 install_date date, installed boolean not null default false,
 fill_out jsonb not null default '[]'::jsonb,        -- [{category, complete, pending}]
 todo jsonb not null default '[]'::jsonb,            -- [{who, text, done}]
 code_findings jsonb not null default '{}'::jsonb,   -- {prepared, bullets:[{label,text}], sources:[{label,url}]}
 na_items text[] not null default '{}',
 files_pending text,
 notion_page_id text,
 last_ai_update text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.awl_job_stages (
 job_id uuid not null references public.awl_jobs(id) on delete cascade,
 stage_no int not null check (stage_no between 1 and 7),
 name text not null,
 score int not null default 0, total int not null default 1,
 na boolean not null default false,
 owner text,
 say_this jsonb not null default '[]'::jsonb,        -- ["Tell Claude: …", …] in order
 items jsonb not null default '[]'::jsonb,           -- [{item, who, detail, status}]
 then_text text,
 primary key (job_id, stage_no)
);

create table if not exists public.awl_job_files (
 id uuid primary key default gen_random_uuid(),
 job_id uuid not null references public.awl_jobs(id) on delete cascade,
 kind text not null check (kind in ('before','measure','render','zone','pamphlet','permit_package','landlord','sealed','spec','vector','other')),
 sign_no int,
 name text not null check (length(name) between 1 and 200),
 path text not null unique,                          -- storage object key in bucket awl-job-files
 type text not null,
 size int,
 created_at timestamptz not null default now()
);

create table if not exists public.awl_job_events (
 id uuid primary key default gen_random_uuid(),
 job_id uuid not null references public.awl_jobs(id) on delete cascade,
 at date not null default current_date,
 text text not null check (length(text) between 1 and 500),
 created_at timestamptz not null default now()
);

create index if not exists awl_job_files_job on public.awl_job_files(job_id, kind, sign_no);
create index if not exists awl_job_events_job on public.awl_job_events(job_id, at desc, created_at desc);

-- Status automations: the same four rules the Notion board used, now in the database
create or replace function public.awl_jobs_before_write() returns trigger language plpgsql as $$
begin
 new.updated_at := now();
 if new.total_cost is not null and new.deposit_amount is null then new.deposit_amount := round(new.total_cost/2, 2); end if;
 if new.installed then new.status := 'Completed';
 elsif new.install_date is not null then new.status := 'Installation Scheduled';
 elsif new.permit_status = 'Pending Approval' then new.status := 'Awaiting Permit';
 elsif new.feasibility_verdict is not null then new.status := 'In Progress';
 end if;
 return new;
end $$;
drop trigger if exists awl_jobs_before_write on public.awl_jobs;
create trigger awl_jobs_before_write before insert or update on public.awl_jobs for each row execute function public.awl_jobs_before_write();

alter table public.awl_jobs enable row level security;
alter table public.awl_job_stages enable row level security;
alter table public.awl_job_files enable row level security;
alter table public.awl_job_events enable row level security;
revoke all on table public.awl_jobs, public.awl_job_stages, public.awl_job_files, public.awl_job_events from public, anon, authenticated;
grant select, insert, update, delete on table public.awl_jobs, public.awl_job_stages, public.awl_job_files, public.awl_job_events to service_role;

-- Private bucket for job files; served only through the awl-jobs edge function
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('awl-job-files','awl-job-files', false, 26214400, array['image/png','image/jpeg','image/webp','image/gif','application/pdf','application/zip','image/svg+xml'])
on conflict (id) do nothing;
