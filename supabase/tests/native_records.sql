-- Run as database owner in a single transaction. No fixture survives rollback.
begin;
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  ex uuid := gen_random_uuid();
  first_set uuid := gen_random_uuid();
  flags jsonb;
  actual numeric;
begin
  insert into auth.users(id) values (a),(b);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  insert into public.exercises(id,user_id,name,is_bodyweight) values(ex,a,'Test squat',false);
  insert into public.sets(id,user_id,exercise_id,weight,reps,performed_at,failed,notes) values
    (first_set,a,ex,100,5,'2026-03-28 22:30+00',false,null),
    (gen_random_uuid(),a,ex,150,2,'2026-03-28 23:30+00',false,'Warm-up'),
    (gen_random_uuid(),a,ex,300,1,'2026-03-29 01:30+00',true,null),
    (gen_random_uuid(),a,ex,30,13,'2026-03-29 02:30+00',false,null);
  flags := public.upsert_pr_for_set(first_set,'Europe/Amsterdam');
  if (flags->>'new_1rm')::boolean is distinct from true then raise exception 'missing record'; end if;
  select value into actual from public.workout_records('Europe/Amsterdam') where metric='1rm';
  if actual is distinct from 112.5 then raise exception 'Brzycki mismatch %',actual; end if;
  select value into actual from public.personal_records where metric='weight';
  if actual is distinct from 100 then raise exception 'weight mismatch'; end if;
  select value into actual from public.personal_records where metric='volume';
  if actual is distinct from 690 then raise exception 'Amsterdam volume mismatch %',actual; end if;
  select value into actual from public.workout_records('America/New_York') where metric='volume';
  if actual is distinct from 1190 then raise exception 'New York volume mismatch %',actual; end if;
  update public.sets set weight=90 where id=first_set;
  perform public.recompute_prs('America/New_York');
  if (select value from public.personal_records where metric='weight') is distinct from 90 then raise exception 'edit'; end if;
  perform set_config('request.jwt.claim.sub', b::text, true);
  if exists(select from public.sets where id=first_set) or exists(select from public.workout_records('UTC')) then
    raise exception 'unexpected access';
  end if;
  begin
    perform public.upsert_pr_for_set(first_set,'UTC');
    raise exception 'foreign set accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', a::text, true);
  delete from public.sets where id=first_set;
  perform public.recompute_prs();
  if exists(select from public.personal_records where metric='1rm') then raise exception 'stale estimate'; end if;
end
$test$;
select 'passed' as result;
rollback;
