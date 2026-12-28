import { afterEach, expect, it, vi } from 'vitest';
import { readOfficialNews } from '@/lib/news-publication/source';

afterEach(() => vi.unstubAllGlobals());
const shortReason = '공식 기사 본문이 700자 미만입니다.';
const title = '군 복무 청년 지원 개선방안';
const url = 'https://www.korea.kr/news/policyNewsView.do?newsId=148972915';
const body = '군 복무 청년의 의료비 부담을 완화하기 위한 개선방안이 발표됐습니다. '.repeat(30);
function html(caption = '정부는 2027년 7월부터 도입할 예정이라고 발표했습니다.') {
  return `<h1>${title}</h1><div class="article_head"><h2>의료비 지원 범위 확대<br>내년 7월부터 시행 예정</h2></div>
    <div class="info">2026.10.06</div><div class="article_body"><p>${body}</p>
    <figure><img src="사진주소"><figcaption>${caption}</figcaption></figure></div>
    <aside><figure><figcaption>관련 없는 배너 설명</figcaption></figure></aside>`;
}
it('본문 정리에서 빠지던 부제와 사진 설명의 시행 예정일을 사실 근거에 보존한다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(html())));
  const source = await readOfficialNews(url, title);
  expect(source.body).toContain('내년 7월부터 시행 예정');
  expect(source.body).toContain('2027년 7월부터 도입할 예정');
  expect(source.body).not.toContain('관련 없는 배너 설명');
  expect(source.body).not.toContain('사진주소');
});
it.each([636, 699, 700])('사진 설명과 부제를 제외한 본문 %i자로 판단한다', async length => {
  const page = html('긴 사진 설명'.repeat(40)).replace(body, '가'.repeat(length));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(page)));
  if (length < 700) await expect(readOfficialNews(url, title)).rejects.toThrow(shortReason);
  else expect((await readOfficialNews(url, title)).body).toContain('긴 사진 설명');
});

it('접속 실패, 본문 누락, 제목과 날짜 오류는 분량 부족으로 처리하지 않는다', async () => {
  const short = html().replace(body, '가'.repeat(636));
  for (const response of [new Response('', { status: 503 }), new Response(html().replace(body, '')),
    new Response(short.replace(title, '다른 기사')), new Response(short.replace('2026.10.06', '2026.02.30'))]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    await expect(readOfficialNews(url, title)).rejects.toThrow(/접속|제목|날짜|확인하지 못/);
  }
});

it('본문이 같아도 시행 예정일이 바뀌면 원문 변경으로 판별한다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(html()))
    .mockResolvedValueOnce(new Response(html('정부는 2027년 8월부터 도입할 예정이라고 발표했습니다.'))));
  const first = await readOfficialNews(url, title);
  const changed = await readOfficialNews(url, title);
  expect(first.hash).not.toBe(changed.hash);
});
it.each([120, 636, 699])('단독 사진 설명도 본문 %i자에 더하지 않는다', async length => {
  const page = html().replace(body, '가'.repeat(length) + '<figcaption>' + '사진 설명'.repeat(150) + '</figcaption>');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(page)));
  await expect(readOfficialNews(url, title)).rejects.toThrow(shortReason);
});
it('수집일과 다른 발표일을 짧은 글로 확정하지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(html().replace(body, '가'.repeat(636)))));
  await expect(readOfficialNews(url, title, '2026-10-07')).rejects.toThrow('날짜');
});
it('강조 표시로 생긴 공백과 그림 문자의 저장 길이를 글자 수에 더하지 않는다', async () => {
  const paragraph = '가'.repeat(350) + '<strong>' + '나'.repeat(348) + '</strong>🙂';
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(html().replace(body, paragraph))));
  await expect(readOfficialNews(url, title)).rejects.toThrow(shortReason);
});
