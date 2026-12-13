-- One materialized record collection per account. Legacy clients reuse the last device zone.
create table barbell_private.record_zones (
  user_id uuid primary key references auth.users(id) on delete cascade,
  zone text not null
);
alter table barbell_private.record_zones enable row level security;
revoke all on barbell_private.record_zones from public, anon, authenticated;

create function barbell_private.record_zone(owner_id uuid) returns text
language sql stable set search_path = '' as $$
  select coalesce((select zone from barbell_private.record_zones where user_id = owner_id), 'Europe/Amsterdam')
$$;
revoke all on function barbell_private.record_zone(uuid) from public, anon, authenticated;

create or replace function barbell_private.winners(owner_id uuid, exercise_filter uuid)
returns table(exercise_id uuid, metric text, value numeric, set_id uuid, performed_at timestamptz)
language sql stable set search_path = '' as $$
with successful as materialized (
    select s.exercise_id, s.id, s.weight, s.reps, s.performed_at,
           s.notes is distinct from 'Warm-up' as working,
           s.weight * s.reps as volume,
           date_trunc('day', s.performed_at, (select barbell_private.record_zone(owner_id))) as day
    from public.sets s
    where s.user_id = owner_id and not s.failed and s.reps > 0
      and (exercise_filter is null or s.exercise_id = exercise_filter)
), daily as (
    -- Native includes successful warm-ups in total volume only.
    select distinct on (exercise_id, day) exercise_id, day, id,
           sum(volume) over (partition by exercise_id, day) as total
    from successful
    order by exercise_id, day, volume desc, performed_at, id
), candidates as (
    select exercise_id, 'weight' as metric, weight as value, id, performed_at, reps as tie_reps
    from successful where working and weight > 0
    union all
    select exercise_id, '1rm', weight * 36 / (37 - reps), id, performed_at, 0
    from successful where working and weight > 0 and reps between 1 and 12
    union all
    select exercise_id, 'volume', total, id, day, 0 from daily where total > 0
)
select distinct on (c.exercise_id, c.metric) c.exercise_id, c.metric, c.value, c.id as set_id, c.performed_at
from candidates c
order by c.exercise_id, c.metric, c.value desc, c.tie_reps desc, c.performed_at, c.id
$$;

create or replace function barbell_private.club_total(owner_id uuid) returns numeric
language sql stable set search_path = '' as $$
  with lifts as (
    select pr.value, case
      when lower(e.name) like '%squat%' then 'squat'
      when lower(e.name) like '%bench%' then 'bench'
      when lower(e.name) like '%deadlift%' then 'deadlift'
    end as lift
    from public.personal_records pr join public.exercises e on e.id = pr.exercise_id
    where pr.user_id = owner_id and pr.metric = '1rm'
      and lower(e.name) not like '%front squat%' and lower(e.name) not like '%overhead squat%'
  )
  select max(value) filter (where lift='squat') + max(value) filter (where lift='bench')
       + max(value) filter (where lift='deadlift') from lifts
$$;

CREATE OR REPLACE FUNCTION barbell_private.refresh_records(requested_set uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    caller uuid := auth.uid();
    target public.sets%rowtype;
    previous_total numeric;
    current_total numeric;
    threshold constant numeric := 1000.0 / 2.20462;
    flags jsonb;
begin
    if caller is null then
        raise exception 'Sign in required' using errcode = '42501';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(caller::text, 0));
    if requested_set is not null then
        select * into target from public.sets where id = requested_set and user_id = caller;
        if not found then
            raise exception 'Set unavailable' using errcode = '42501';
        end if;
        previous_total := barbell_private.club_total(caller);
    end if;

    -- Materialize once for both the comparison and the write. Rebuilds can
    -- lower records after edits or remove them after the last successful set.
    with winners as materialized (
        select * from barbell_private.winners(caller, target.exercise_id)
    ), removed as (
        delete from public.personal_records p
        where p.user_id = caller
          and (target.exercise_id is null or p.exercise_id = target.exercise_id)
          and not exists (select 1 from winners w where w.exercise_id = p.exercise_id and w.metric = p.metric)
    ), saved as (
        insert into public.personal_records as p (user_id, exercise_id, metric, value, set_id, performed_at)
        select caller, exercise_id, metric, value, set_id, performed_at from winners
        on conflict (user_id, exercise_id, metric) do update
          set value = excluded.value, set_id = excluded.set_id, performed_at = excluded.performed_at
          where (p.value, p.set_id, p.performed_at) is distinct from
                (excluded.value, excluded.set_id, excluded.performed_at)
    )
    select jsonb_object_agg(w.metric,
        not target.failed and (p.value is null or w.value > p.value)
        and case when w.metric = 'volume'
                 then w.performed_at = date_trunc('day', target.performed_at, barbell_private.record_zone(caller))
                 else w.set_id = requested_set end)
    into flags
    from winners w left join public.personal_records p
      on p.user_id = caller and p.exercise_id = w.exercise_id and p.metric = w.metric
    where requested_set is not null;

    if requested_set is null then return null; end if;
    current_total := barbell_private.club_total(caller);
    return jsonb_build_object(
        'new_weight', coalesce((flags->>'weight')::boolean, false),
        'new_1rm', coalesce((flags->>'1rm')::boolean, false),
        'new_volume', coalesce((flags->>'volume')::boolean, false),
        'club_total_1rm', current_total,
        'club_reached_1000', coalesce(previous_total, 0) < threshold and coalesce(current_total, 0) >= threshold
    );
end
$function$
;

-- Only authenticated callers can change their own zone. Lock before comparing.
create function barbell_private.use_record_zone(p_timezone text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text, 0));
  if exists (select 1 from barbell_private.record_zones where user_id=caller and zone=p_timezone) then
    return false;
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name=p_timezone) then
    raise exception 'Unknown time zone' using errcode = '22023';
  end if;
  insert into barbell_private.record_zones(user_id,zone) values (caller,p_timezone)
    on conflict (user_id) do update set zone=excluded.zone;
  return true;
end
$$;

create function public.workout_records(p_timezone text) returns setof public.personal_records
language plpgsql security invoker set search_path = '' as $$
begin
  if barbell_private.use_record_zone(p_timezone) then
    perform barbell_private.refresh_records(null);
  end if;
  return query select * from public.personal_records where user_id=(select auth.uid());
end
$$;

create function public.upsert_pr_for_set(p_set_id uuid, p_timezone text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  changed boolean;
  flags jsonb;
begin
  if p_set_id is null then raise exception 'Set ID required' using errcode = '22004'; end if;
  changed := barbell_private.use_record_zone(p_timezone);
  flags := barbell_private.refresh_records(p_set_id);
  if changed then perform barbell_private.refresh_records(null); end if;
  return flags;
end
$$;

create function public.recompute_prs(p_timezone text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform barbell_private.use_record_zone(p_timezone);
  perform barbell_private.refresh_records(null);
end
$$;

revoke all on function barbell_private.use_record_zone(text), public.workout_records(text),
  public.upsert_pr_for_set(uuid,text), public.recompute_prs(text) from public, anon;
grant execute on function barbell_private.use_record_zone(text), public.workout_records(text),
  public.upsert_pr_for_set(uuid,text), public.recompute_prs(text) to authenticated;

-- Refresh only derived data. Keep record IDs for existing metrics.
lock table public.sets, public.personal_records in share row exclusive mode;
with expected as materialized (
  select u.user_id, w.* from (select distinct user_id from public.sets) u
  cross join lateral barbell_private.winners(u.user_id, null) w
), obsolete as (
  delete from public.personal_records p where not exists (
    select 1 from expected e where (e.user_id,e.exercise_id,e.metric)=(p.user_id,p.exercise_id,p.metric)
  )
)
insert into public.personal_records as p(user_id, exercise_id, metric, value, set_id, performed_at)
select user_id, exercise_id, metric, value, set_id, performed_at from expected
on conflict (user_id,exercise_id,metric) do update
set value=excluded.value, set_id=excluded.set_id, performed_at=excluded.performed_at
where (p.value,p.set_id,p.performed_at) is distinct from (excluded.value,excluded.set_id,excluded.performed_at);
