-- 기존 오전·오후 기회가 끝난 뒤에만 만료일 아침을 사용합니다.
create or replace function public.editorial_news_retry_at(p_finished timestamptz, p_published timestamptz)
returns timestamptz language sql immutable set search_path = pg_catalog as $$
  with expiry as (
    select (p_published at time zone 'Asia/Seoul') + interval '7 days' as deadline
  ), schedule as (
    select (deadline::date + slot) at time zone 'Asia/Seoul' as run_at
    from expiry, lateral (values
      (interval '17 hours 10 minutes'), (interval '11 hours 10 minutes'),
      (interval '17 hours 10 minutes' - interval '1 day')
    ) as slots(slot)
    where deadline::date + slot < deadline
  )
  select least(p_finished + interval '23 hours', coalesce(
    (select max(run_at) from schedule where run_at > p_finished + interval '10 minutes'),
    (select (deadline::date + time '08:10') at time zone 'Asia/Seoul' from expiry
      where deadline::time > time '08:10' and deadline::time <= time '11:10'
        and (deadline::date + time '08:10') at time zone 'Asia/Seoul' > p_finished + interval '10 minutes')
  ));
$$;
revoke all on function public.editorial_news_retry_at(timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.editorial_news_retry_at(timestamptz,timestamptz) to service_role;

-- 일반 후보 예약과 분리합니다. 대상이 없어도 일반 후보로 넘어가지 않습니다.
create function public.screen_expiring_editorial_news(p_mode text, p_seen jsonb default null) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  checked_at timestamptz;
  day_start timestamptz;
  candidate public.news_posts;
  token uuid := gen_random_uuid();
  published integer;
  processing integer;
  attempted integer;
  morning integer;
begin
  if p_mode is null or p_mode not in ('preview','claim','short') then
    raise exception '허용되지 않은 원문 확인 단계입니다.';
  end if;
  -- 일반 회차와 같은 잠금 안에서 한도와 원문 변경 여부를 다시 확인합니다.
  perform pg_advisory_xact_lock(hashtext('keepioo_editorial_daily_budget'));
  checked_at := clock_timestamp();
  day_start := date_trunc('day', checked_at at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  if checked_at < day_start + interval '8 hours 10 minutes'
     or checked_at >= day_start + interval '11 hours 10 minutes' then
    return jsonb_build_object('stopReason','outside_window');
  end if;
  select count(*) filter (where status='published' and published_at >= day_start),
         count(*) filter (where status='processing' and attempted_at > checked_at - interval '10 minutes'),
         count(*) filter (where attempted_at >= day_start and reason is distinct from 'configuration_unavailable'),
         count(*) filter (where attempted_at >= day_start + interval '8 hours 10 minutes')
    into published, processing, attempted, morning from editorial_news_publications;
  if published >= 3 then return jsonb_build_object('stopReason','daily_limit'); end if;
  if published + processing >= 3 then return jsonb_build_object('stopReason','processing'); end if;
  if attempted >= 12 then return jsonb_build_object('stopReason','attempt_limit'); end if;
  if morning >= 6 then return jsonb_build_object('stopReason','candidate_limit'); end if;

  select n.* into candidate from news_posts n
  join editorial_news_publications p on p.source_id=n.source_id and p.news_id=n.id
  where p.status='held' and p.attempted_at < day_start
    and n.is_hidden=false and n.category='news' and n.source_id ~ '^\d{9}$' and n.source_id <> '148972815'
    and n.source_url ~ '^https://www\.korea\.kr/news/(policyNewsView|customizedNewsView)\.do\?newsId='
    and n.published_at + interval '168 hours' > checked_at
    and n.published_at + interval '168 hours' <= day_start + interval '11 hours 10 minutes'
    -- 기존 23시간 대기로 마지막 기회를 놓친 보류 건도 포함합니다. 분량 부족 대기는 유지합니다.
    and (p.next_retry_at <= checked_at or (
      p.next_retry_at >= n.published_at + interval '168 hours'
      and p.next_retry_at <= p.attempted_at + interval '24 hours'
      and p.reason is distinct from '공식 기사 본문이 700자 미만입니다.'))
    and not exists (select 1 from editorial_news_short_sources s where s.news_id=n.id
      and s.retry_at > checked_at and s.snapshot=editorial_source_snapshot(n))
  order by n.published_at, p.attempted_at desc, n.id limit 1 for update of n,p;
  if candidate.id is null then return jsonb_build_object('stopReason','no_candidates'); end if;
  if p_mode='preview' then return editorial_source_snapshot(candidate); end if;
  if editorial_source_snapshot(candidate) is distinct from p_seen then return jsonb_build_object('changed',true); end if;
  if p_mode='short' then
    insert into editorial_news_short_sources(news_id,snapshot,retry_at)
      values(candidate.id,p_seen,editorial_news_short_retry_at(checked_at,candidate.published_at))
      on conflict(news_id) do update set snapshot=excluded.snapshot,retry_at=excluded.retry_at;
    return jsonb_build_object('skipped',true);
  end if;
  -- 보류된 같은 원문만 재예약합니다. 새 기사를 넣거나 공개된 행을 바꾸지 않습니다.
  update editorial_news_publications set status='processing',lease_token=token,attempted_at=checked_at,reason=null
    where source_id=candidate.source_id and news_id=candidate.id and status='held' and attempted_at < day_start;
  if not found then return jsonb_build_object('changed',true); end if;
  return to_jsonb(candidate) || jsonb_build_object('lease_token',token);
end $$;
revoke all on function public.screen_expiring_editorial_news(text,jsonb) from public, anon, authenticated;
grant execute on function public.screen_expiring_editorial_news(text,jsonb) to service_role;

-- 대기 중 원문이 만료되면 공개 저장만 거절합니다. 보류 근거 저장은 유지합니다.
create or replace function public.finish_editorial_news(p_source_id text, p_token uuid,
  p_article jsonb, p_hash text, p_evidence jsonb, p_reason text,
  p_title text, p_url text, p_updated_at timestamptz) returns boolean
language plpgsql security invoker set search_path = public, pg_temp as $$
declare changed integer;
begin
  perform pg_advisory_xact_lock(hashtext('keepioo_editorial_daily_budget'));
  update editorial_news_publications p set
    status = case when p_article is null then 'held' else 'published' end,
    article = p_article, source_hash = p_hash, evidence = p_evidence, reason = p_reason,
    published_at = case when p_article is null then null else now() end,
    next_retry_at = case
      when p_article is not null then now() + interval '1 day'
      else coalesce((
        select public.editorial_news_short_retry_at(now(), n.published_at)
        from news_posts n where p_reason = '공식 기사 본문이 700자 미만입니다.'
          and n.id = p.news_id and n.source_id = p_source_id
          and n.updated_at is not distinct from p_updated_at and n.title = p_title and n.source_url = p_url
      ), public.editorial_news_retry_at(now(),
        (select n.published_at from news_posts n where n.id = p.news_id and n.source_id = p_source_id)))
      end
  where p.source_id = p_source_id and p.lease_token = p_token and p.status = 'processing'
    and p.attempted_at > clock_timestamp() - interval '10 minutes'
    and (p_article is null or exists(select 1 from news_posts n where n.id = p.news_id
      and n.published_at + interval '168 hours' > clock_timestamp()
      and n.source_id = p_source_id and n.is_hidden = false and n.title = p_title
      and n.source_url = p_url and n.updated_at is not distinct from p_updated_at));
  get diagnostics changed = row_count;
  return changed = 1;
end $$;
revoke all on function public.finish_editorial_news(text,uuid,jsonb,text,jsonb,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.finish_editorial_news(text,uuid,jsonb,text,jsonb,text,text,text,timestamptz) to service_role;
