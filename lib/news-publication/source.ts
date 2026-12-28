import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { cleanDetailBody, parseDetailBodyHtml } from '@/lib/news-collectors/korea-kr-detail';
import { officialNewsId, normalizeSourceText } from './validation';

export interface OfficialNewsSource {
  title: string; url: string; body: string; hash: string; publishedAt: string;
}

// 최초 읽기와 공개 직전 읽기가 같은 기사인지 확인합니다. 외부 이동은 따라가지 않습니다.
export async function readOfficialNews(url: string, expectedTitle: string, expectedDate?: string): Promise<OfficialNewsSource> {
  if (!officialNewsId(url)) throw new Error('공식 기사 주소가 아닙니다.');
  const response = await fetch(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('공식 원문에 접속하지 못했습니다.');
  const html = await response.text();
  const $ = load(html);
  const title = $('h1').first().text().trim();
  const date = $('.info').first().text().match(/(20\d{2})\.(\d{2})\.(\d{2})/);
  const publishedAt = date ? `${date[1]}-${date[2]}-${date[3]}` : '';
  const titleKey = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '');
  // 사진 설명과 부제는 사실 대조에만 쓰고 본문 분량에 포함하지 않습니다.
  const container = $('.article_body').first().length ? $('.article_body').first() : $('.view_cont').first();
  const main = container.clone();
  main.find('figure, figcaption, .article_head, script, style, button').remove();
  // 글자를 꾸미는 표시는 공백을 만들지 않습니다. 검수 근거용 원문은 기존 형태로 보존합니다.
  main.find('strong,b,span,a,i,em,u,small,sub,sup,mark').each((_, node) => {
    $(node).replaceWith($(node).contents());
  });
  const countedText = cleanDetailBody(main.html() ?? '').replace(/\s+/gu, ' ').trim();
  const mainBody = parseDetailBodyHtml(html) ?? countedText.slice(0, 20000);
  // 공용 정리 도구가 제거하는 부제·사진 설명에도 시행일 같은 중요한 사실이 있습니다.
  // 사진 파일이나 배너 설명은 가져오지 않고 기사 안의 설명 문장만 근거에 보존합니다.
  const subtitle = $('.article_head h2').first().clone();
  subtitle.find('br').replaceWith('\n');
  const captions = container.find('figcaption')
    .map((_, element) => $(element).text().trim()).get();
  const body = [subtitle.text().trim(), mainBody, ...captions].filter(Boolean).join('\n');
  if (!title || titleKey(title) !== titleKey(expectedTitle) || !/[가-힣]/u.test(countedText) || !publishedAt
    || (expectedDate !== undefined && expectedDate !== publishedAt)
    || new Date(`${publishedAt}T00:00:00Z`).toISOString().slice(0, 10) !== publishedAt)
    throw new Error('기사 제목, 날짜 또는 본문을 확인하지 못했습니다.');
  // 제목과 날짜를 확인하고 본문을 읽은 경우에만 분량 보류를 구분합니다.
  if (Array.from(countedText).length < 700 || Array.from(mainBody).length < 700)
    throw new Error('공식 기사 본문이 700자 미만입니다.');
  return { title, url, body, publishedAt, hash: createHash('sha256').update(normalizeSourceText(`${title}\n${publishedAt}\n${body}`)).digest('hex') };
}
