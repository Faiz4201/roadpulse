create table public.rp_users (
 id uuid primary key default gen_random_uuid(), username text unique not null,
 name text not null, password_hash text not null, is_admin boolean not null default false,
 must_change boolean not null default false, created_at timestamptz default now()
);
create table public.rp_sessions (
 token text primary key, user_id uuid references public.rp_users on delete cascade,
 expires timestamptz not null
);
create table public.rp_limits (bucket text primary key, attempts int not null, expires timestamptz not null);
create table public.rp_queue (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.rp_users,
 created_at timestamptz default now(), state text default 'pending' check(state in ('pending','approved','rejected')),
 photo_hash text unique not null, details jsonb not null, hazard_id uuid references public.hazards
);
create table public.rp_votes (
 user_id uuid references public.rp_users, hazard_id uuid references public.hazards on delete cascade,
 primary key(user_id,hazard_id)
);
do $$ declare t text; begin
 foreach t in array array['rp_users','rp_sessions','rp_queue','rp_votes','rp_limits'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated,public',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
create function public.rp_limit(k text, seconds int) returns int language plpgsql as $$
declare n int;
begin
 delete from rp_limits where expires < now();
 insert into rp_limits values(k,1,now()+make_interval(secs=>seconds))
 on conflict(bucket) do update set attempts=rp_limits.attempts+1 returning attempts into n;
 return n;
end $$;
create function public.rp_vote(uid uuid,hid uuid) returns void language plpgsql as $$
begin
 insert into rp_votes values(uid,hid);
 update hazards set confirmations_count=confirmations_count+1 where id=hid and status!='resolved';
 if not found then raise exception 'Unavailable'; end if;
end $$;
create function public.rp_review(qid uuid, points integer) returns void language plpgsql as $$
declare q rp_queue; d jsonb; hid uuid; tier text;
begin
 select * into strict q from rp_queue where id=qid and state='pending' for update;
 d:=q.details;
 if points=-1 then update rp_queue set state='rejected' where id=qid; return; end if;
 if points not in (25,55,85) then raise exception 'Invalid priority'; end if;
 tier:=case points when 25 then 'LOW' when 55 then 'MEDIUM' else 'HIGH' end;
 perform pg_advisory_xact_lock(hashtext(d->>'hazard_type'));
 select id into hid from find_nearby_hazard((d->>'latitude')::float8,(d->>'longitude')::float8,d->>'hazard_type',20);
 if hid is null then
 insert into hazards(hazard_type,latitude,longitude,severity_score,priority,ai_summary,raw_image_url,annotated_image_url,city,ward_or_area)
 values(d->>'hazard_type',(d->>'latitude')::float8,(d->>'longitude')::float8,points,tier,'Reviewed by RoadPulse admin',d->>'raw_image_url',d->>'annotated_image_url',d->>'city',d->>'ward_or_area') returning id into hid;
 else
 update hazards set severity_score=points,priority=tier where id=hid;
 end if;
 insert into rp_votes values(q.user_id,hid) on conflict do nothing;
 update hazards set confirmations_count=(select count(*) from rp_votes where hazard_id=hid) where id=hid;
 insert into hazard_reports(hazard_id,raw_image_url,annotated_image_url,note) values(hid,d->>'raw_image_url',d->>'annotated_image_url',d->>'note');
 update rp_queue set state='approved',hazard_id=hid where id=qid;
end $$;
revoke execute on function rp_review(uuid,int),rp_vote(uuid,uuid),rp_limit(text,int) from public, anon, authenticated;
grant execute on function rp_review(uuid,int),rp_vote(uuid,uuid),rp_limit(text,int) to service_role;
