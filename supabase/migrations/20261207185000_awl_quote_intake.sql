-- Do not apply until a separately approved rollout.
create table public.awl_quote_requests (
  request_id uuid primary key,
  receipt_id uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  contact_hash text not null,
  payload jsonb not null check (jsonb_typeof(payload)='object')
);
create index awl_quote_created_idx on public.awl_quote_requests (created_at desc, receipt_id desc);
create index awl_quote_contact_idx on public.awl_quote_requests (contact_hash,created_at desc);
alter table public.awl_quote_requests enable row level security;
revoke all on public.awl_quote_requests from PUBLIC, anon, authenticated;
grant select,insert on public.awl_quote_requests to service_role;

create function public.awl_store_quote(q_request uuid, q_contact text, q_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare existing public.awl_quote_requests%rowtype;
begin
  -- Serialize the low-volume public intake so limits and idempotency are atomic.
  perform pg_catalog.pg_advisory_xact_lock(903582117);
  select * into existing from public.awl_quote_requests where request_id=q_request;
  if found then
    if existing.payload<>q_data then return jsonb_build_object('status','conflict'); end if;
    return jsonb_build_object('status','existing','receipt',existing.receipt_id);
  end if;
  if (select count(*) from public.awl_quote_requests where created_at>now()-interval '1 hour')>=60
     or (select count(*) from public.awl_quote_requests where contact_hash=q_contact and created_at>now()-interval '1 hour')>=4 then
    return jsonb_build_object('status','limited');
  end if;
  insert into public.awl_quote_requests(request_id,contact_hash,payload) values(q_request,q_contact,q_data) returning * into existing;
  return jsonb_build_object('status','created','receipt',existing.receipt_id);
end;
$$;
revoke all on function public.awl_store_quote(uuid,text,jsonb) from PUBLIC, anon, authenticated;
grant execute on function public.awl_store_quote(uuid,text,jsonb) to service_role;
