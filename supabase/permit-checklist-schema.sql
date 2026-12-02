create table public.awl_permit_tasks (
 project_id text not null references public.awl_permit_imports(source_id),
 task_id text not null,
 label text not null check (length(trim(label)) between 1 and 180),
 created_at timestamptz,
 completed_at timestamptz,
 primary key (project_id,task_id),
 check (created_at is null or completed_at is null or completed_at >= created_at)
);
alter table public.awl_permit_tasks enable row level security;
revoke all on table public.awl_permit_tasks from public, anon, authenticated;
grant select,insert,update on table public.awl_permit_tasks to service_role;