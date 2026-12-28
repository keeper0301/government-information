import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { queueStatusLabel } from '@/lib/news-publication/queue-status';

const path = 'supabase/migrations/20261228010000_news_candidate_budget.sql';
it('관리자 안내는 새 후보 12건과 공개 3편을 구분한다', () => {
  expect(queueStatusLabel({ reason: 'attempt_limit' })).toContain('12건');
  expect(queueStatusLabel({ reason: 'daily_limit' })).toContain('3편');
  expect(existsSync(path)).toBe(true);
});

// 외부 연결이 없는 일회용 저장소에서 실제 예약 함수와 대기 화면의 집계를 대조합니다.
it.runIf(process.env.KEEP_IO_SQL === '1')('만료 임박과 최신을 교대로 뽑고 공개·처리 중 건수를 함께 제한한다', () => {
  const read = (name: string) => readFileSync('supabase/migrations/' + name + '.sql', 'utf8');
  const result = spawnSync('docker', ['run', '--pull=never', '--rm', '-i', '--network', 'none',
    '--user', 'postgres', 'postgres:17.11-alpine3.24', 'sh', '-ec',
    'initdb -A trust -D /tmp/db >/dev/null; pg_ctl -D /tmp/db -o "-k /tmp" -l /tmp/log start >/dev/null; psql -X -h /tmp -v ON_ERROR_STOP=1 -qAt'],
  { encoding: 'utf8', timeout: 45000, input: `
    create role anon; create role authenticated; create role service_role;
    create table news_posts(id uuid primary key default gen_random_uuid(), source_id text,
      source_url text, published_at timestamptz, is_hidden boolean, category text, body text);
    ${read('20261007002000_editorial_news_automation')}
    ${read('20261007004000_editorial_news_same_candidate_retry')}
    ${read('20261020000000_editorial_news_queue_status')}
    ${existsSync(path) ? readFileSync(path, 'utf8') : ''}
    insert into news_posts(source_id,source_url,published_at,is_hidden,category,body)
      select (100000000+i)::text,'https://www.korea.kr/news/policyNewsView.do?newsId='||(100000000+i),
      now()-case when i=1 then interval '8 days' when i=2 then interval '6 days'
        when i=3 then interval '5 days 1 hour' else i * interval '1 hour' end,
      false,'news',repeat('가',700) from generate_series(1,16) i;
    select claim_editorial_news_with_status()->>'source_id';
    select claim_editorial_news_with_status()->>'source_id';
    select claim_editorial_news_with_status()->>'source_id';
    select claim_editorial_news_with_status()->>'stopReason';
    update editorial_news_publications set status='published',published_at=now();
    select claim_editorial_news_with_status()->>'stopReason';
    do $$ begin
      for i in 4..12 loop
        update editorial_news_publications set status='held',published_at=null,next_retry_at=now()+interval '1 day';
        perform claim_editorial_news_with_status();
      end loop;
    end $$;
    update editorial_news_publications set status='held', next_retry_at=now()+interval '1 day';
    select editorial_news_queue_status()->>'attempted';
    select claim_editorial_news_with_status()->>'stopReason';
    select count(*) from editorial_news_publications;
    select has_function_privilege('anon','public.claim_editorial_news()', 'execute');
    select has_function_privilege('authenticated','public.editorial_news_queue_status()', 'execute');
    -- 새 후보 한도에 도달해도 같은 날 이미 검사한 기사의 복구 기회를 유지합니다.
    update editorial_news_publications set next_retry_at=now() where source_id='100000002';
    select claim_editorial_news_with_status()->>'source_id';
    select editorial_news_queue_status()->>'attempted';
    -- 한국 시간 기준 전날의 시도는 오늘 한도를 차지하지 않습니다.
    update editorial_news_publications set status='held',attempted_at=now()-interval '1 day',
      next_retry_at=now()+interval '1 day';
    select editorial_news_queue_status()->>'attempted';
    select claim_editorial_news_with_status()->>'source_id';
  ` });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim().split(/\r?\n/)).toEqual([
    '100000002','100000004','100000003','processing','daily_limit','12','attempt_limit','12','f',
    'f','100000002','12','0','100000014',
  ]);
}, 50000);
