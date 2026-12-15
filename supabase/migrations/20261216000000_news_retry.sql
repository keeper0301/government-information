-- 다음 날 같은 회차의 처리 지연을 흡수하고, 유효기간 내 마지막 회차를 놓치지 않습니다.
create or replace function public.editorial_news_retry_at(p_finished timestamptz, p_published timestamptz)
returns timestamptz language sql immutable set search_path = pg_catalog as $$
  with expiry as (
    select (p_published at time zone 'Asia/Seoul') + interval '7 days' as deadline
  ), schedule as (
    select (deadline::date + slot) at time zone 'Asia/Seoul' as last_slot
    from expiry, lateral (values
      (interval '17 hours 10 minutes'), (interval '11 hours 10 minutes'),
      (interval '17 hours 10 minutes' - interval '1 day')
    ) as slots(slot)
    where deadline::date + slot < deadline
    order by last_slot desc limit 1
  )
  -- 같은 작업의 예약 유효시간 안에는 다시 선택하지 않습니다.
  select least(p_finished + interval '23 hours',
    (select last_slot from schedule where last_slot > p_finished + interval '10 minutes'));
$$;
revoke all on function public.editorial_news_retry_at(timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.editorial_news_retry_at(timestamptz,timestamptz) to service_role;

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
    next_retry_at = case when p_article is null then public.editorial_news_retry_at(now(),
      (select n.published_at from news_posts n where n.id = p.news_id and n.source_id = p_source_id))
      else now() + interval '1 day' end
  where p.source_id = p_source_id and p.lease_token = p_token and p.status = 'processing'
    and p.attempted_at > now() - interval '10 minutes'
    and (p_article is null or exists(select 1 from news_posts n where n.id = p.news_id
      and n.source_id = p_source_id and n.is_hidden = false and n.title = p_title
      and n.source_url = p_url and n.updated_at is not distinct from p_updated_at));
  get diagnostics changed = row_count;
  return changed = 1;
end $$;
revoke all on function public.finish_editorial_news(text,uuid,jsonb,text,jsonb,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.finish_editorial_news(text,uuid,jsonb,text,jsonb,text,text,text,timestamptz) to service_role;
