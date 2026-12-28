import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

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
