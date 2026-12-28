-- 분량이 확인된 짧은 글만 마지막 정기 회차에 다시 읽습니다.
-- 마지막 기회가 지났으면 후보 유효기간 이후로 넘겨 같은 회차의 재선정을 막습니다.
create or replace function public.editorial_news_short_retry_at(p_finished timestamptz, p_published timestamptz)
returns timestamptz language sql immutable strict set search_path = pg_catalog as $$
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
  select coalesce(max(run_at), p_published + interval '168 hours 1 second')
  from schedule where run_at > p_finished + interval '10 minutes';
$$;
revoke all on function public.editorial_news_short_retry_at(timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.editorial_news_short_retry_at(timestamptz,timestamptz) to service_role;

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
    and p.attempted_at > now() - interval '10 minutes'
    and (p_article is null or exists(select 1 from news_posts n where n.id = p.news_id
      and n.source_id = p_source_id and n.is_hidden = false and n.title = p_title
      and n.source_url = p_url and n.updated_at is not distinct from p_updated_at));
  get diagnostics changed = row_count;
  return changed = 1;
end $$;
revoke all on function public.finish_editorial_news(text,uuid,jsonb,text,jsonb,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.finish_editorial_news(text,uuid,jsonb,text,jsonb,text,text,text,timestamptz) to service_role;
