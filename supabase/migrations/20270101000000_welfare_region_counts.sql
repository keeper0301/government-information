-- 공개 목록의 원래 지역 표기별로 집계합니다. 지역 이름 해석은 목록과 같은 웹 규칙을 씁니다.
-- 호출자의 읽기 권한만 사용하고 한국 날짜와 전체 합계를 함께 반환합니다.
create function public.public_welfare_region_groups()
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  with clock_day as (
    select (now() at time zone 'Asia/Seoul')::date as today
  ), grouped as (
    select w.region, count(*) as n
    from public.welfare_programs w cross join clock_day c
    where w.is_hidden = false and w.duplicate_of_id is null
      and w.source_code not in ('youth-v1', 'legacy')
      and (
        w.apply_end is null or w.apply_end >= c.today
        -- 분기별 재접수 예외는 목록과 동일한 포천시 원문 한 건에만 적용합니다.
        or (c.today between date '2027-04-01' and date '2027-11-30'
          and w.id = 'f8a186dc-6972-4dd8-bfe6-b6d3f2567acb'
          and w.source_code = 'press_l2_confirm'
          and w.source_id = 'e460ed21-ec3d-423d-bbdf-5b0335542e24'
          and w.source_url = 'https://www.pocheon.go.kr/www/selectBbsNttView.do?bbsNo=5014&nttNo=807649&key=3731&pageUnit=10&pageIndex=1'
          and w.apply_start = date '2027-03-01' and w.apply_end = date '2027-03-31')
      )
    group by w.region
  )
  select jsonb_build_object(
    'day', (select today from clock_day),
    'total', sum(n),
    'groups', jsonb_agg(jsonb_build_array(region, n))
  ) from grouped;
$$;

revoke all on function public.public_welfare_region_groups() from public;
grant execute on function public.public_welfare_region_groups() to anon, authenticated;
