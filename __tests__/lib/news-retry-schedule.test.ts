import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

const migration = () => readFileSync('supabase/migrations/20261216000000_news_retry.sql', 'utf8');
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
    select '2026-12-14 17:10:58'::timestamptz + interval '1 day' > '2026-12-15 17:10:51'::timestamptz;
    select public.editorial_news_retry_at('2026-12-14 17:10:58', '2026-12-13 09:00');
    select public.editorial_news_retry_at('2026-12-14 11:11', '2026-12-08 09:00');
    select public.editorial_news_retry_at('2026-12-14 17:11', '2026-12-08 17:10');
    select public.editorial_news_retry_at('2026-12-14 17:11', '2026-12-08 08:30');
  ` });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim().split(/\r?\n/)).toEqual([
    'f', 't', 't', 't', '2026-12-15 16:10:58+09', '2026-12-14 17:10:00+09', '2026-12-15 11:10:00+09', '2026-12-15 16:11:00+09',
  ]);
}, 50000);
