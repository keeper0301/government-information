-- 본문이 짧은 원문의 확인 상태만 저장합니다. 기사, 검수 이력, 공개 한도와 분리합니다.
create table public.editorial_news_short_sources (
  news_id uuid primary key references public.news_posts(id) on delete cascade,
  snapshot jsonb not null, retry_at timestamptz not null
);
alter table public.editorial_news_short_sources enable row level security;
revoke all on public.editorial_news_short_sources from public, anon, authenticated;
grant select, insert, update on public.editorial_news_short_sources to service_role;

-- 확인 중에 제목·주소·발표 시각·수집본이 바뀌면 이전 결과로 예약하지 않습니다.
create function public.editorial_source_snapshot(n public.news_posts) returns jsonb
language sql stable security invoker set search_path = public, pg_temp set timezone = 'UTC' as $$
  select jsonb_build_object('id', n.id, 'source_id', n.source_id, 'title', n.title,
    'source_url', n.source_url, 'published_at', n.published_at, 'updated_at', n.updated_at)
$$;
revoke all on function public.editorial_source_snapshot(public.news_posts) from public, anon, authenticated;
grant execute on function public.editorial_source_snapshot(public.news_posts) to service_role;

-- 새 후보는 하루 12개까지이며, 이미 검사한 같은 후보의 복구 재시도는 새 후보로 세지 않습니다.
create function public.screen_editorial_news(p_mode text, p_seen jsonb default null) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  candidate public.news_posts;
  attempted_today integer;
  token uuid := gen_random_uuid();
begin
  if p_mode is null or p_mode not in ('preview','claim','short','legacy') then
    raise exception '허용되지 않은 원문 확인 단계입니다.';
  end if;
  perform pg_advisory_xact_lock(hashtext('keepioo_editorial_daily_budget'));
  if (select count(*) from editorial_news_publications where
    (status = 'published' and published_at >= day_start) or
    (status = 'processing' and attempted_at > now() - interval '10 minutes')) >= 3
    then
    if p_mode = 'legacy' then return null; end if;
    return jsonb_build_object('stopReason', editorial_news_queue_status()->>'reason');
  end if;
  -- 예약과 집계를 같은 잠금 안에서 처리하여 두 실행이 마지막 자리를 함께 쓰지 않게 합니다.
  select count(*) into attempted_today from editorial_news_publications
    where attempted_at >= day_start and reason is distinct from 'configuration_unavailable';
  select n.* into candidate from news_posts n
  left join editorial_news_publications p on p.source_id = n.source_id
  where n.source_id ~ '^\d{9}$' and n.source_id <> '148972815'
    and n.source_url ~ '^https://www\.korea\.kr/news/(policyNewsView|customizedNewsView)\.do\?newsId='
    and not exists (select 1 from editorial_news_short_sources s where s.news_id = n.id
      and s.retry_at > now() and s.snapshot = editorial_source_snapshot(n))
    and n.is_hidden = false and n.category = 'news'
    and n.published_at between now() - interval '7 days' and now()
    and (p_mode <> 'legacy' or length(n.body) >= 700)
    -- 설정 오류로 집계에서 제외한 기사는 다시 예약할 때 새 자리가 필요합니다.
    and (attempted_today < 12 or (p.attempted_at >= day_start and p.reason is distinct from 'configuration_unavailable'))
    and (p.source_id is null or (p.status = 'held' and p.next_retry_at <= now())
      or (p.status = 'processing' and p.attempted_at < now() - interval '10 minutes'))
  -- 홀수 번째 자리는 남은 시간이 48시간 이하인 기사 중 가장 오래된 순서입니다.
  -- 임박한 기사가 없거나 짝수 번째이면 최신 순으로 돌아갑니다.
  order by case when attempted_today % 2 = 0 and n.published_at <= now() - interval '5 days'
                then n.published_at end asc nulls last,
           n.published_at desc,
           -- 같은 만료 시각 안에서만 교정 전의 보류 기록에 한 번 우선권을 줍니다.
           -- 재검수하면 attempted_at이 바뀌므로 다음 회차까지 우선권이 이어지지 않습니다.
           case when attempted_today % 2 = 0 and n.published_at <= now() - interval '5 days'
                     and p.status = 'held' and p.attempted_at < day_start then
             case
               when n.source_id = '148977736' and p.attempted_at < timestamptz '2026-12-28 21:27:14.751+09'
                 and p.reason = '기사 고유의 구체적인 정보가 부족해 보류했습니다.' then 1
               when n.source_id = '148978646' and p.attempted_at < timestamptz '2026-12-28 21:27:14.751+09'
                 and p.reason = '원문에서 확인하지 못한 숫자: 1년.' then 2
               when n.source_id = '148977349' and p.attempted_at < timestamptz '2026-12-28 21:01:55+09'
                 and p.reason = '주제에 맞는 허가된 자료사진이 없습니다.' then 3
             end
           end asc nulls last, n.id limit 1 for update of n;
  if candidate.id is null then
    if p_mode = 'legacy' then return null; end if;
    return jsonb_build_object('stopReason', editorial_news_queue_status()->>'reason');
  end if;
  if p_mode = 'preview' then return editorial_source_snapshot(candidate); end if;
  if p_mode <> 'legacy' and editorial_source_snapshot(candidate) is distinct from p_seen then
    return jsonb_build_object('changed', true);
  end if;
  if p_mode = 'short' then
    -- 마지막 회차에 원문 보완 여부만 다시 확인하며 초안 작성이나 검수 자리를 쓰지 않습니다.
    insert into editorial_news_short_sources(news_id, snapshot, retry_at)
      values(candidate.id, p_seen, editorial_news_short_retry_at(now(), candidate.published_at))
      on conflict(news_id) do update set snapshot=excluded.snapshot, retry_at=excluded.retry_at;
    return jsonb_build_object('skipped',true);
  end if;
  insert into editorial_news_publications(source_id, news_id, status, lease_token)
    values(candidate.source_id, candidate.id, 'processing', token)
  on conflict(source_id) do update set status = 'processing', lease_token = token,
    attempted_at = now(), news_id = candidate.id, reason = null;
  return to_jsonb(candidate) || jsonb_build_object('lease_token', token);
end $$;
revoke all on function public.screen_editorial_news(text,jsonb) from public, anon, authenticated;
grant execute on function public.screen_editorial_news(text,jsonb) to service_role;

-- 이전 웹 버전과의 배포 순서 호환성을 유지합니다.
create or replace function public.claim_editorial_news() returns jsonb
language sql security invoker set search_path = public, pg_temp as $$
  select public.screen_editorial_news('legacy')
$$;
revoke all on function public.claim_editorial_news() from public, anon, authenticated;
grant execute on function public.claim_editorial_news() to service_role;

-- 예약하거나 한도를 소비하지 않고 현재 후보 상태만 읽습니다.
create or replace function public.editorial_news_queue_status() returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
with budget as (
  select
    count(*) filter (where status = 'published' and published_at >=
      date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') as published,
    count(*) filter (where status = 'processing' and attempted_at > now() - interval '10 minutes') as processing,
    count(*) filter (where attempted_at >=
      date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
      and reason is distinct from 'configuration_unavailable') as attempted
  from editorial_news_publications
), candidates as (
  select p.status, p.next_retry_at, p.attempted_at, p.reason,
    p.source_id is null or p.status = 'held' and p.next_retry_at <= now()
      or p.status = 'processing' and p.attempted_at < now() - interval '10 minutes' as ready
  from news_posts n left join editorial_news_publications p on p.source_id = n.source_id
  where n.source_id ~ '^\d{9}$' and n.source_id <> '148972815'
    and n.source_url ~ '^https://www\.korea\.kr/news/(policyNewsView|customizedNewsView)\.do\?newsId='
    and not exists (select 1 from editorial_news_short_sources s where s.news_id = n.id
      and s.retry_at > now() and s.snapshot = editorial_source_snapshot(n))
    and n.is_hidden = false and n.category = 'news'
    and n.published_at between now() - interval '7 days' and now()
), counts as (
  select count(*) filter (where ready and (b.attempted < 12 or (reason is distinct from 'configuration_unavailable' and attempted_at >=
    date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'))) as eligible,
    count(*) filter (where ready) as ready,
    count(*) filter (where status = 'held' and next_retry_at > now()) as waiting
  from candidates cross join budget b
)
select jsonb_build_object('checkedAt', now(), 'published', b.published, 'processing', b.processing,
  'attempted', b.attempted, 'eligible', c.eligible, 'waiting', c.waiting,
  'reason', case
    when b.published >= 3 then 'daily_limit'
    when b.published + b.processing >= 3 then 'processing'
    when c.eligible > 0 then 'ready'
    when c.ready > 0 and b.attempted >= 12 then 'attempt_limit'
    when b.processing > 0 then 'processing'
    when c.waiting > 0 then 'retry_wait'
    else 'no_candidates' end)
from budget b cross join counts c;
$$;
revoke all on function public.editorial_news_queue_status() from public, anon, authenticated;
grant execute on function public.editorial_news_queue_status() to service_role;
