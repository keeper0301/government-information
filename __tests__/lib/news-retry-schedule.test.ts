import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

// 실제 함수의 시계만 고정합니다. 운영 함수에 기준 시각을 넘기는 우회 경로를 만들지 않습니다.
it.runIf(process.env.KEEP_IO_SQL === '1')('전날 보류된 만료 임박 기사만 한 번 예약하고 원문과 기한을 재확인한다', () => {
  const read = (name: string) => readFileSync('supabase/migrations/' + name + '.sql', 'utf8');
  const sql = read('20261230000000_news_expiry_retry').replace(':= clock_timestamp();', ":= current_setting('test.clock')::timestamptz;");
  const result = spawnSync('docker', ['run', '--pull=never', '--rm', '-i', '--network', 'none',
    '--user', 'postgres', 'postgres:17.11-alpine3.24', 'sh', '-ec',
    'initdb -A trust -D /tmp/db >/dev/null; pg_ctl -D /tmp/db -o "-k /tmp" -l /tmp/log start >/dev/null; psql -X -h /tmp -v ON_ERROR_STOP=1 -qAt'],
  { encoding: 'utf8', timeout: 45000, input: `
    create role anon; create role authenticated; create role service_role;
    create table news_posts(id uuid primary key default gen_random_uuid(), source_id text,
      source_url text, published_at timestamptz, is_hidden boolean, category text, body text,
      title text default '제목', updated_at timestamptz);
    ${read('20261007002000_editorial_news_automation')}
    ${migration()}
    ${readFileSync(shortPath, 'utf8')}
    ${read('20261228030000_news_source_screen')}
    select public.editorial_news_retry_at('2026-12-30 17:11+09','2026-12-24 09:00+09')
      > '2026-12-31 09:00+09'::timestamptz;
    ${sql}
    select public.editorial_news_retry_at('2026-12-30 17:11+09','2026-12-24 09:00+09')
      = '2026-12-31 08:10+09'::timestamptz;
    select public.editorial_news_retry_at('2026-12-30 11:11+09','2026-12-24 09:00+09')
      = '2026-12-30 17:10+09'::timestamptz;
    set timezone='UTC';
    set test.clock='2026-12-31 08:09:59+09';
    select screen_expiring_editorial_news('preview')->>'stopReason';
    set test.clock='2026-12-31 08:10+09';
    insert into news_posts(source_id,source_url,published_at,is_hidden,category)
      select (100000000+i)::text,'https://www.korea.kr/news/policyNewsView.do?newsId='||(100000000+i),
        '2026-12-24 09:00+09'::timestamptz + case i when 1 then interval '-50 minutes'
          when 2 then interval '3 hours' when 7 then interval '1 hour' else interval '0' end,
        i=3,'news' from generate_series(1,7) i;
    insert into editorial_news_publications(source_id,news_id,status,attempted_at,next_retry_at)
      select source_id,id,'held','2026-12-30 17:11+09','2026-12-31 16:11+09' from news_posts where source_id<>'100000004';
    update editorial_news_publications set attempted_at='2026-12-31 08:01+09' where source_id='100000005';
    create temp table seen as select screen_expiring_editorial_news('preview') item;
    select item->>'source_id' from seen;
    update news_posts set title='변경' where source_id='100000006';
    select screen_expiring_editorial_news('claim',item)->>'changed' from seen;
    update seen set item=screen_expiring_editorial_news('preview');
    select screen_expiring_editorial_news('claim',item)->>'source_id' from seen;
    select screen_expiring_editorial_news('claim',item)->>'changed' from seen;
    update editorial_news_publications set status='held' where status='processing';
    update seen set item=screen_expiring_editorial_news('preview');
    select item->>'source_id' from seen;
    select screen_expiring_editorial_news('short',item)->>'skipped' from seen;
    select screen_expiring_editorial_news('preview')->>'stopReason';
    select count(*) from editorial_news_publications where attempted_at='2026-12-31 08:10+09';
    update news_posts set title='보완' where source_id='100000007';
    update seen set item=screen_expiring_editorial_news('preview');
    set test.clock='2026-12-31 10:00+09';
    select screen_expiring_editorial_news('claim',item)->>'stopReason' from seen;
    select has_function_privilege('authenticated','public.screen_expiring_editorial_news(text,jsonb)','execute');
    -- 웹에서 검사한 후 저장 직전에 기한이 지나도 공개하지 않습니다.
    update editorial_news_publications set status='processing',attempted_at=now() where source_id='100000006';
    update news_posts set published_at=now()-interval '168 hours' where source_id='100000006';
    select finish_editorial_news(p.source_id,p.lease_token,'{}',null,null,null,n.title,n.source_url,n.updated_at)
      from editorial_news_publications p join news_posts n on n.id=p.news_id where p.source_id='100000006';
    update news_posts set published_at=now()-interval '167 hours' where source_id='100000006';
    select finish_editorial_news(p.source_id,p.lease_token,'{}',null,null,null,n.title,n.source_url,n.updated_at)
      from editorial_news_publications p join news_posts n on n.id=p.news_id where p.source_id='100000006';
  ` });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim().split(/\r?\n/)).toEqual(['t','t','t','outside_window','100000006','true','100000006','true',
    '100000007','true','no_candidates','1','no_candidates','f','f','t']);
}, 50000);

const migration = () => readFileSync('supabase/migrations/20261216000000_news_retry.sql', 'utf8');
const shortPath = 'supabase/migrations/20261228000000_news_short_source_retry.sql';
it('분량 부족만 별도 처리하고 후보 선택 한도는 변경하지 않는다', () => {
  const sql = readFileSync(shortPath, 'utf8');
  expect(sql).toContain("p_reason = '공식 기사 본문이 700자 미만입니다.'");
  expect(sql).not.toMatch(/claim_editorial_news|editorial_news_queue_status/);
  expect(sql).toContain('p.lease_token = p_token');
  expect(sql).toContain('n.updated_at is not distinct from p_updated_at');
});
it('보류 시에만 시각을 바꾸고 예약 소유권과 원문 확인을 유지한다', () => {
  const sql = migration();
  expect(sql).toContain('p.lease_token = p_token');
  expect(sql).toContain('n.updated_at is not distinct from p_updated_at');
  expect(sql).toContain("when p_article is null then public.editorial_news_retry_at");
});

// 기존 로컬 시험 이미지로만 실행하며 운영 연결은 허용하지 않습니다.
it.runIf(process.env.KEEP_IO_SQL === '1')('초 단위 지연과 마지막 오전·오후 기회, 만료 경계를 확인한다', () => {
  const result = spawnSync('docker', ['run', '--pull=never', '--rm', '-i', '--network', 'none',
    '--user', 'postgres', 'postgres:17.11-alpine3.24', 'sh', '-ec',
    'initdb -A trust -D /tmp/db >/dev/null; pg_ctl -D /tmp/db -o "-k /tmp" -l /tmp/log start >/dev/null; psql -X -h /tmp -v ON_ERROR_STOP=1 -qAt'],
  { encoding: 'utf8', timeout: 45000, input: `
    create role anon; create role authenticated; create role service_role;
    ${migration()}
    ${readFileSync(shortPath, 'utf8')}
    set timezone='Asia/Seoul';
    create table news_posts(id int, source_id text, published_at timestamptz, is_hidden boolean,
      title text, source_url text, updated_at timestamptz);
    create table editorial_news_publications(news_id int, source_id text, lease_token uuid, status text,
      attempted_at timestamptz, article jsonb, source_hash text, evidence jsonb, reason text,
      published_at timestamptz, next_retry_at timestamptz);
    insert into news_posts values (1, 'a', now(), false, '기사', '주소', null);
    insert into editorial_news_publications values (1,'a',gen_random_uuid(),'processing',now());
    begin;
    select finish_editorial_news('a',gen_random_uuid(),null,null,null,'보류',null,null,null);
    select finish_editorial_news('a',lease_token,null,null,null,'보류',null,null,null) from editorial_news_publications;
    select status='held' and next_retry_at=now()+interval '23 hours' from editorial_news_publications;
    rollback;
    begin;
    update news_posts set published_at = current_date - interval '2 days' + interval '9 hours';
    select finish_editorial_news('a',lease_token,null,null,null,'공식 기사 본문이 700자 미만입니다.',
      '기사','주소',null) from editorial_news_publications;
    select status='held' and next_retry_at=current_date + interval '4 days 17 hours 10 minutes'
      from editorial_news_publications;
    rollback;
    -- 검사 도중 수집본이 갱신됐으면 기존의 마지막 재시도 기회를 놓치지 않습니다.
    begin;
    update news_posts set updated_at=now(), published_at = (
      select min(slot) + interval '1 hour' - interval '7 days'
      from (values (current_date + time '11:10'), (current_date + time '17:10'),
        (current_date + 1 + time '11:10')) as slots(slot)
      where slot > now() + interval '10 minutes'
    );
    select finish_editorial_news('a',lease_token,null,null,null,'공식 기사 본문이 700자 미만입니다.',
      '기사','주소',null) from editorial_news_publications;
    select next_retry_at=public.editorial_news_retry_at(now(),n.published_at)
      from editorial_news_publications p join news_posts n on n.id=p.news_id;
    rollback;
    select '2026-12-14 17:10:58'::timestamptz + interval '1 day' > '2026-12-15 17:10:51'::timestamptz;
    select public.editorial_news_retry_at('2026-12-14 17:10:58', '2026-12-13 09:00');
    select public.editorial_news_retry_at('2026-12-14 11:11', '2026-12-08 09:00');
    select public.editorial_news_retry_at('2026-12-14 17:11', '2026-12-08 17:10');
    select public.editorial_news_retry_at('2026-12-14 17:11', '2026-12-08 08:30');
    select public.editorial_news_short_retry_at('2026-12-28 17:11', '2026-12-24 09:00');
    select public.editorial_news_short_retry_at('2026-12-28 17:11', '2026-12-24 17:10');
    select public.editorial_news_short_retry_at('2026-12-30 17:11', '2026-12-24 09:00');
    select public.editorial_news_short_retry_at('2026-12-30 17:00', '2026-12-24 09:00');
    select has_function_privilege('anon','public.editorial_news_short_retry_at(timestamptz,timestamptz)','execute');
    begin;
    select finish_editorial_news('a',lease_token,'{}',null,null,null,'기사','주소',null)
      from editorial_news_publications;
    select status='published' and published_at=now() from editorial_news_publications;
    rollback;
    set timezone='UTC';
    select public.editorial_news_short_retry_at('2026-12-28 08:11', '2026-12-24 00:00');
  ` });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim().split(/\r?\n/)).toEqual([
    'f', 't', 't', 't', 't', 't', 't', 't', '2026-12-15 16:10:58+09', '2026-12-14 17:10:00+09', '2026-12-15 11:10:00+09', '2026-12-15 16:11:00+09',
    '2026-12-30 17:10:00+09', '2026-12-31 11:10:00+09', '2026-12-31 09:00:01+09',
    '2026-12-31 09:00:01+09', 'f', 't', 't', '2026-12-30 08:10:00+00',
  ]);
}, 50000);
