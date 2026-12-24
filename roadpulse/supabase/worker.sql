-- Additive, repeatable migration for the laptop's narrowly scoped worker.
create table if not exists public.rp_worker (
 id integer primary key check (id = 1), token_hash text not null,
 expires timestamptz not null, last_seen timestamptz
);
alter table public.rp_worker enable row level security;
revoke all on public.rp_worker from public, anon, authenticated;
grant select, insert, update, delete on public.rp_worker to service_role;
alter table public.rp_queue add column if not exists verdict jsonb;
alter table public.rp_queue add column if not exists worker_lease uuid;
alter table public.rp_queue add column if not exists worker_lease_until timestamptz;
create index if not exists rp_pending_worker_idx on public.rp_queue (created_at) where state='pending';

create or replace function public.rp_worker_claim_v2(worker_hash text) returns jsonb
language plpgsql security invoker set search_path = public, extensions as $$
declare q rp_queue; lease uuid;
begin
 update rp_worker set last_seen=now() where id=1 and token_hash=worker_hash and expires>now();
 if not found then return jsonb_build_object('status','unauthorized'); end if;
 select * into q from rp_queue where state='pending'
 and (worker_lease_until is null or worker_lease_until<now())
 order by created_at,id limit 1 for update skip locked;
 if not found then return jsonb_build_object('status','idle'); end if;
 lease:=gen_random_uuid();
 update rp_queue set worker_lease=lease, worker_lease_until=now()+interval '5 minutes' where id=q.id;
 return jsonb_build_object('status','job','id',q.id,'lease',lease,
 'hazard_type',q.details->>'hazard_type','raw_image_url',q.details->>'raw_image_url');
end $$;

create or replace function public.rp_worker_finish_v2(worker_hash text, qid uuid, lease uuid, decision jsonb) returns text
language plpgsql security invoker set search_path = public, extensions as $$
declare q rp_queue; d jsonb; hid uuid; points integer; tier text;
begin
 -- Prevent revocation or concurrent completion from racing publication.
 perform 1 from rp_worker where id=1 and token_hash=worker_hash and expires>now() for share;
 if not found then return 'unauthorized'; end if;
 select * into q from rp_queue where id=qid and state='pending' and worker_lease=lease
 and worker_lease_until>=now() for update;
 if not found then return 'stale'; end if;
 if decision->>'match' is null or decision->>'match' not in ('likely','unlikely','uncertain')
 or decision->>'priority' is null or decision->>'priority' not in ('low','medium','high','uncertain') then
   raise exception 'Invalid decision';
 end if;
 points:=case when decision->>'match'='likely' then
 case decision->>'priority' when 'low' then 25 when 'medium' then 55 when 'high' then 85 else -1 end else -1 end;
 if points=-1 then
   update rp_queue set state='rejected',verdict=decision,worker_lease=null,worker_lease_until=null where id=qid;
   return 'rejected';
 end if;
 d:=q.details;
 tier:=case points when 25 then 'LOW' when 55 then 'MEDIUM' else 'HIGH' end;
 perform pg_advisory_xact_lock(hashtext(d->>'hazard_type'));
 select id into hid from find_nearby_hazard((d->>'latitude')::float8,(d->>'longitude')::float8,d->>'hazard_type',20);
 if hid is null then
   insert into hazards(hazard_type,latitude,longitude,severity_score,priority,ai_summary,raw_image_url,annotated_image_url,city,ward_or_area)
   values(d->>'hazard_type',(d->>'latitude')::float8,(d->>'longitude')::float8,points,tier,
     'Gemma AI-screened photo. Visual priority estimate only; not verified on site.',d->>'raw_image_url',d->>'raw_image_url',d->>'city',d->>'ward_or_area') returning id into hid;
 end if;
 -- Keep an existing pin's priority and human-review evidence intact.
 insert into rp_votes values(q.user_id,hid) on conflict do nothing;
 update hazards set confirmations_count=greatest(1,(select count(*) from rp_votes where hazard_id=hid)) where id=hid;
 insert into hazard_reports(hazard_id,raw_image_url,annotated_image_url,note) values(hid,d->>'raw_image_url',d->>'raw_image_url',d->>'note');
 update rp_queue set state='approved',verdict=decision,hazard_id=hid,worker_lease=null,worker_lease_until=null where id=qid;
 return 'approved';
end $$;
revoke execute on function public.rp_worker_claim_v2(text),public.rp_worker_finish_v2(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.rp_worker_claim_v2(text),public.rp_worker_finish_v2(text,uuid,uuid,jsonb) to service_role;
