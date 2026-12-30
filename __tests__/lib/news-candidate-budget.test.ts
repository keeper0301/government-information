import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { queueStatusLabel } from '@/lib/news-publication/queue-status';

const path = 'supabase/migrations/20261228010000_news_candidate_budget.sql';
const priorityPath = 'supabase/migrations/20261228020000_news_retry_priority.sql';
it('관리자 안내는 새 후보 12건과 공개 3편을 구분한다', () => {
  expect(queueStatusLabel({ reason: 'attempt_limit' })).toContain('12건');
  expect(queueStatusLabel({ reason: 'daily_limit' })).toContain('3편');
  expect(existsSync(path)).toBe(true);
  expect(existsSync(priorityPath)).toBe(true);
});

it.runIf(process.env.KEEP_IO_SQL === '1')('마지막 재검수도 공개·진행 중 3건과 하루 12건, 회차 6건을 넘지 않는다', () => {
  const lines = runQueue(`
    set timezone='Asia/Seoul'; ${readFileSync('supabase/migrations/20261230000000_news_expiry_retry.sql', 'utf8').replace(':= clock_timestamp();', ":= current_date + time '08:10';")}
    insert into news_posts(source_id,source_url,published_at,is_hidden,category)
      select (100000000+i)::text,'https://www.korea.kr/news/policyNewsView.do?newsId='||(100000000+i),
        current_date - 7 + time '09:00',false,'news' from generate_series(1,13) i;
    insert into editorial_news_publications(source_id,news_id,status,attempted_at,next_retry_at)
      select source_id,id,'held',current_date-1,current_date from news_posts;
    update editorial_news_publications set attempted_at=current_date+time '08:10' where source_id <= '100000012';
    select screen_expiring_editorial_news('preview')->>'stopReason';
    update editorial_news_publications set attempted_at=current_date-1 where source_id > '100000006';
    select screen_expiring_editorial_news('preview')->>'stopReason';
    update editorial_news_publications set status='processing' where source_id <= '100000003';
    select screen_expiring_editorial_news('preview')->>'stopReason';
    update editorial_news_publications set status='published',published_at=current_date where status='processing';
    select screen_expiring_editorial_news('preview')->>'stopReason';`);
  expect(lines).toEqual(['attempt_limit','candidate_limit','processing','daily_limit']);
}, 50000);
// 외부 연결이 없는 일회용 저장소에서 실제 예약 함수와 대기 화면의 집계를 대조합니다.
function runQueue(scenario: string) {
  const read = (name: string) => readFileSync('supabase/migrations/' + name + '.sql', 'utf8');
  const result = spawnSync('docker', ['run', '--pull=never', '--rm', '-i', '--network', 'none',
    '--user', 'postgres', 'postgres:17.11-alpine3.24', 'sh', '-ec',
    'initdb -A trust -D /tmp/db >/dev/null; pg_ctl -D /tmp/db -o "-k /tmp" -l /tmp/log start >/dev/null; psql -X -h /tmp -v ON_ERROR_STOP=1 -qAt'],
  { encoding: 'utf8', timeout: 45000, input: `
    create role anon; create role authenticated; create role service_role;
    create table news_posts(id uuid primary key default gen_random_uuid(), source_id text,
      source_url text, published_at timestamptz, is_hidden boolean, category text, body text,
      title text default '제목', updated_at timestamptz);
    ${read('20261007002000_editorial_news_automation')}
    ${read('20261007004000_editorial_news_same_candidate_retry')}
    ${read('20261020000000_editorial_news_queue_status')}
    ${existsSync(path) ? readFileSync(path, 'utf8') : ''}
    ${readFileSync(priorityPath, 'utf8')}
    ${read('20261228000000_news_short_source_retry')}
    ${read('20261228030000_news_source_screen')}
    ${scenario}
  ` });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trim().split(/\r?\n/);
}
it.runIf(process.env.KEEP_IO_SQL === '1')('만료 임박과 최신을 교대로 뽑고 공개·처리 중 건수를 함께 제한한다', () => {
  const lines = runQueue(`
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
    -- 설정 오류로 집계하지 않았던 후보는 한도가 찼을 때 13번째 자리를 받을 수 없습니다.
    insert into editorial_news_publications(source_id,news_id,status,reason)
      select source_id,id,'held','configuration_unavailable' from news_posts where source_id='100000016';
    select editorial_news_queue_status()->>'eligible';
    select claim_editorial_news_with_status()->>'stopReason';
    select editorial_news_queue_status()->>'attempted';
    delete from editorial_news_publications where source_id='100000016';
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
  `);
  expect(lines).toEqual([
    '100000002','100000004','100000003','processing','daily_limit','12','attempt_limit','12',
    '0','attempt_limit','12','f','f','100000002','12','0','100000014',
  ]);
}, 50000);

// 발표 시각이 같은 11개와 최신 후보를 함께 넣어 오전·오후 6자리씩 재현합니다.
it.runIf(process.env.KEEP_IO_SQL === '1')('교정한 보류 건을 만료 임박 순서에서만 앞당기고 중복·재시도 대기·공개 한도를 지킨다', () => {
  const lines = runQueue(`
    begin;
    insert into news_posts(id,source_id,source_url,published_at,is_hidden,category,body)
      select lpad(i::text,32,'0')::uuid,s,'https://www.korea.kr/news/policyNewsView.do?newsId='||s,
        now()-case when i<=11 then interval '6 days' else i*interval '1 minute' end,
        false,'news',repeat('가',700)
      from (select i, case i when 7 then '148977736' when 8 then '148977349'
        when 9 then '148978646' else (100000000+i)::text end s from generate_series(1,19) i) n;
    insert into editorial_news_publications(source_id,news_id,status,attempted_at,next_retry_at,reason)
      select source_id,id,'held',least(now()-interval '3 days','2026-12-26 08:11+00'),now()-interval '2 days',
        case source_id when '148977736' then '기사 고유의 구체적인 정보가 부족해 보류했습니다.'
          when '148978646' then '원문에서 확인하지 못한 숫자: 1년.'
          else '주제에 맞는 허가된 자료사진이 없습니다.' end
      from news_posts where source_id in ('148977736','148977349','148978646');
    savepoint initial;
    -- 처리 중인 한 기사를 다시 선택하지 않고 세 자리를 모두 쓰면 멈춥니다.
    select claim_editorial_news_with_status()->>'source_id';
    select claim_editorial_news_with_status()->>'source_id';
    select claim_editorial_news_with_status()->>'source_id';
    select claim_editorial_news_with_status()->>'stopReason';
    update editorial_news_publications set status='published',published_at=now() where status='processing';
    select claim_editorial_news_with_status()->>'stopReason';
    rollback to initial;
    update editorial_news_publications set next_retry_at=now()+interval '1 hour' where source_id='148977736';
    select claim_editorial_news_with_status()->>'source_id';
    rollback to initial;
    update news_posts set published_at=now()-interval '6 days 1 hour' where source_id='100000001';
    select claim_editorial_news_with_status()->>'source_id';
    rollback to initial;
    -- 배포 이후 보류나 다른 사유에는 이전 교정의 우선권이 없습니다.
    update editorial_news_publications set attempted_at='2026-12-28 21:27:14.751+09'
      where source_id in ('148977736','148978646');
    update editorial_news_publications set reason='다른 보류 사유' where source_id='148977349';
    select claim_editorial_news_with_status()->>'source_id';
    rollback to initial;
    -- 만료 임박 구간 밖에서는 동일 시각의 교정 기사도 일반 순서를 지킵니다.
    update news_posts set published_at=now()-interval '2 days';
    select claim_editorial_news_with_status()->>'source_id';
    rollback to initial;
    -- 같은 기사에 수집 행이 두 개 있어도 처리 중인 원문 번호는 한 번만 뽑습니다.
    insert into news_posts(source_id,source_url,published_at,is_hidden,category,body)
      select source_id,source_url,published_at,is_hidden,category,body from news_posts where source_id='148977736';
    create temp table picks(position int, source_id text unique not null);
    do $$ begin
      for i in 1..12 loop
        insert into picks values(i,claim_editorial_news_with_status()->>'source_id');
        update editorial_news_publications set status='held',next_retry_at=now()+interval '1 day'
          where status='processing';
      end loop;
    end $$;
    select string_agg(source_id,',' order by position) from picks;
    select claim_editorial_news_with_status()->>'stopReason';
    rollback;
  `);
  expect(lines).toEqual([
    '148977736','100000012','148978646','processing','daily_limit','148978646','100000001',
    '100000001','100000001',
    '148977736,100000012,148978646,100000013,148977349,100000014,100000001,100000015,100000002,100000016,100000003,100000017',
    'attempt_limit',
  ]);
}, 50000);

it.runIf(process.env.KEEP_IO_SQL === '1')('본문 확인 전에는 자리를 쓰지 않고 짧은 글과 오래된 확인 결과는 제외한다', () => {
  const lines = runQueue(`
    insert into news_posts(source_id,source_url,published_at,is_hidden,category,body)
      select i::text,'https://www.korea.kr/news/policyNewsView.do?newsId='||i,
        now()-case when i=148978745 then interval '1 day' else interval '2 days' end,
        false,'news',repeat('가',case when i=148978745 then 727 else 150 end)
      from generate_series(148978745,148978746) i;
    create temp table seen as select screen_editorial_news('preview') as item;
    select item->>'source_id' from seen;
    select editorial_news_queue_status()->>'attempted';
    select screen_editorial_news('short',item)->>'skipped' from seen;
    select editorial_news_queue_status()->>'eligible';
    select screen_editorial_news('claim',item)->>'changed' from seen;
    select count(*) from editorial_news_publications;
    update seen set item=screen_editorial_news('preview');
    select item->>'source_id' from seen;
    update news_posts set title='수정 제목' where source_id='148978746';
    select screen_editorial_news('short',item)->>'changed' from seen;
    update seen set item=screen_editorial_news('preview');
    select screen_editorial_news('claim',item)->>'source_id' from seen;
    select editorial_news_queue_status()->>'attempted';
    select count(*) from editorial_news_short_sources;
    -- 같은 수집본은 다시 뽑지 않고 자료가 갱신된 경우에만 분량을 재확인합니다.
    select screen_editorial_news('preview')->>'stopReason';
    update news_posts set updated_at=now() where source_id='148978745';
    select screen_editorial_news('preview')->>'source_id';
    select editorial_news_queue_status()->>'attempted';
    select has_function_privilege('authenticated','public.screen_editorial_news(text,jsonb)','execute');
    select has_table_privilege('anon','public.editorial_news_short_sources','select');
  `);
  expect(lines).toEqual(['148978745','0','true','1','true','0','148978746','true','148978746','1','1',
    'processing','148978745','1','f','f']);
}, 50000);
