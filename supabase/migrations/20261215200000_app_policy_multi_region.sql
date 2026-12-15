-- 모든 방문자에게 같은 지역·분야의 대표 정책 번호를 보냅니다. 개인 조건은 받지 않습니다.
create or replace function public.app_policy_examples(area_prefixes text[], field_name text)
returns table (id uuid)
language sql stable security invoker set search_path = ''
as $$
  with candidates as (
    select w.id, w.created_at, regexp_replace(w.region, '(도|시|군|구)청$', '\1') as region, w.title, w.apply_end, w.target, unnest(
      w.age_tags || w.occupation_tags || w.household_tags || w.household_target_tags ||
      array[w.income_target_level, case when w.category = '양육' then '양육' end]
    ) as tag
    from public.welfare_programs w
    where cardinality(area_prefixes) <= 10 and w.duplicate_of_id is null and w.source_code not in ('legacy','youth-v1')
      and (w.apply_end is null or w.apply_end >= (now() at time zone 'Asia/Seoul')::date)
      and (field_name = '' or w.category = field_name)
      and (cardinality(area_prefixes) = 0 or w.region = '전국'
        or exists (
          select 1 from unnest(string_to_array(w.region, ',')) area
          cross join unnest(area_prefixes) p
          where btrim(area) not like '광주시%' and starts_with(btrim(area), p)
        ))
  ), unique_cards as (
    select distinct on (tag, region, title, apply_end) *
    from candidates order by tag, region, title, apply_end, created_at desc, id
  ), ranked as (
    select c.id, row_number() over(partition by c.tag order by
      case when c.tag = '대학생' and c.title like '%대학생%' then 0 else 1 end,
      c.created_at desc, c.id) n
    from unique_cards c where c.tag is not null
      -- 학생을 채용할 기업과 학생 본인을 구분합니다.
      and (c.tag <> '대학생' or (
        coalesce(c.target, '') not in ('중소기업','창업벤처','소상공인','기업')
        and c.title !~ '참여 *기업|기업체 *모집'
        and (c.title || ' ' || coalesce(c.target, '')) ~ '대학생|대학 *재학|대학원생|학자금'
      ))
  )
  select distinct r.id from ranked r where r.n <= 3 order by r.id limit 150
$$;
revoke all on function public.app_policy_examples(text[], text) from public;
grant execute on function public.app_policy_examples(text[], text) to anon, authenticated;
