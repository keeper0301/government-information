-- 한국 날짜별로 서버 여러 대가 같은 요청 한도를 사용한다.
create table public.local_welfare_usage (
  usage_day date primary key,
  request_count integer not null default 0 check (request_count >= 0),
  blocked_until timestamptz,
  daily_blocked boolean not null default false
);
alter table public.local_welfare_usage enable row level security;
revoke all on public.local_welfare_usage from public, anon, authenticated;
grant select, insert, update on public.local_welfare_usage to service_role;

-- 외부 요청 직전에 한 건을 확보한다. 통신 실패도 보수적으로 횟수에 포함한다.
create function public.local_welfare_request(action_name text, daily_limit integer, wait_seconds integer)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  today date := (clock_timestamp() at time zone 'Asia/Seoul')::date;
  usage_row public.local_welfare_usage;
begin
  if daily_limit is null or daily_limit not between 1 and 100000 or action_name is null or
     action_name not in ('reserve','daily','cooldown') then
    raise exception '요청량 관리 입력 오류';
  end if;
  insert into public.local_welfare_usage(usage_day) values(today)
    on conflict (usage_day) do nothing;
  select * into strict usage_row from public.local_welfare_usage
    where usage_day = today for update;
  if action_name = 'daily' then
    update public.local_welfare_usage set daily_blocked = true where usage_day = today;
    return 'daily';
  end if;
  if action_name = 'cooldown' then
    update public.local_welfare_usage
      set blocked_until = greatest(blocked_until, clock_timestamp() +
        make_interval(secs => greatest(1, least(coalesce(wait_seconds,60),86400))))
      where usage_day = today;
    return 'cooldown';
  end if;
  if usage_row.daily_blocked or usage_row.request_count >= daily_limit then return 'daily'; end if;
  -- 자정 직전의 일시 제한은 다음 날까지 이어질 수 있다.
  if exists(select 1 from public.local_welfare_usage
      where usage_day >= today - 1 and blocked_until > clock_timestamp()) then
    return 'cooldown';
  end if;
  update public.local_welfare_usage set request_count = request_count + 1 where usage_day = today;
  return 'ok';
end;
$$;
revoke all on function public.local_welfare_request(text,integer,integer) from public, anon, authenticated;
grant execute on function public.local_welfare_request(text,integer,integer) to service_role;
