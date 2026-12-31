import { sourceContextIssue } from '@/lib/news-publication/source-context';
import { expect, it, vi } from 'vitest';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { matchesApprovedNews } from '@/lib/news-publication/approved-list';
import { reviewedCopy } from '@/lib/news-publication/reviewed-copy';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));

// 당시 공개된 편집본으로 교정 대상과 목록 승인 값이 일치하는지 확인합니다.
const original: EditorialNews = {
  "slug": "policy-brief-148977158",
  "title": "교육부와 관계기관이 진단한 청소년 디지털 안전과 민관 협력 과제",
  "answer": "교육부 등 관계 기관은 포럼을 열고 신종 사이버폭력과 생성형 AI 확산에 따른 위험 실태를 짚어보며, 기술적 대응과 교육 윤리 확립을 포함한 민관 협력 방안을 논의했습니다.",
  "audience": "청소년 디지털 안전에 관심이 있는 시민, 교육 관계자",
  "question": "청소년의 디지털 일상에 나타난 새로운 위험에 대응하기 위해 어떤 논의가 이루어졌는가?",
  "sections": [
    {
      "heading": "사이버폭력 양상과 소년보호사건 통계",
      "paragraphs": [
        "디지털 환경 변화로 청소년이 처한 온라인 공간의 위험성이 커지는 가운데, 관련 법률 위반에 따른 소년보호사건 추이가 공개되었습니다.",
        "2016년부터 2025년 사이 특례법 위반 사건은 1060건에서 2257건으로 약 2.1배 증가했으며, 관련 법률 위반 사건은 725건에서 1877건으로 약 2.6배 늘어난 것으로 나타났습니다."
      ]
    },
    {
      "heading": "민간 기업의 AI 위험 분류체계와 교육적 활용",
      "paragraphs": [
        "민간 연구 기관에서는 인류 보편적 가치와 한국적 특수성 등을 고려해 AI 위험을 나누는 한국형 AI 위험 분류체계를 개발해 소개했습니다.",
        "생성형 AI가 학습과 소통 도구로 쓰이면서 교육 현장에서도 안전한 기술 활용과 올바른 지도 방안을 함께 마련해야 한다는 목소리가 제기되었습니다."
      ]
    },
    {
      "heading": "입시 공정성과 학교생활기록부 기재 원칙",
      "paragraphs": [
        "학생의 AI 활용이 늘어나면서 학교 평가와 입시 과정에서 요구되는 공정성과 기록의 신뢰성 문제가 중요한 과제로 부각되었습니다.",
        "기재 요령에 따라 생성형 AI가 만든 자료를 서술형 항목에 그대로 입력하는 행위는 금지되며, 교사 역시 허위나 과장 내용이 들어가지 않도록 검토해야 합니다."
      ]
    },
    {
      "heading": "사회적 안전망 구축을 위한 협력 과제",
      "paragraphs": [
        "학교의 조기 발견과 상담만으로는 온라인 갈등을 완전히 해소하기 어렵기 때문에 정부와 플랫폼, 민간 기업의 유기적인 공조가 강조되었습니다.",
        "일방적인 기술 차단보다는 위험을 미리 예방하고 피해 발생 시 신속히 대처하는 사회적 안전망을 다지는 방향으로 논의가 모아졌습니다."
      ]
    }
  ],
  "checkedAt": "2026-12-31",
  "guideSlug": "",
  "sourceUrl": "https://www.korea.kr/news/customizedNewsView.do?newsId=148977158&keyType=KW01",
  "updatedAt": "2026-12-31",
  "sourceTitle": "AI 시대, 청소년의 디지털 안전은 누가 책임질까?…'2026 Digital SAFE 포럼'",
  "sourceAgency": "정책기자단 엄정우",
  "classification": {
    "regions": [
      "unclassified"
    ],
    "benefits": [
      "교육"
    ]
  },
  "additionalSources": [],
  "sourcePublishedAt": "2026-12-26",
  "automaticPublication": {
    "checkedAt": "2026-12-31T02:10:27.122Z",
    "sourceHash": "6bcd5c49747eeca6d294490edc30a7e21218719a09f95f57acf72c162827fc6f"
  }
};

it('통계와 해설을 보완하고 기존 주소와 발행 정보를 유지한다', () => {
  const copy = reviewedCopy(original);
  expect(copy).not.toBeNull();
  const body = copy!.sections.flatMap(section => section.paragraphs).join(' ');
  expect(body).toContain('성폭력범죄의 처벌 등에 관한 특례법');
  expect(body).toContain('아동·청소년의 성보호에 관한 법률');
  expect(body).toContain('전체 청소년');
  expect(body).toContain('기자');
  const scope = '소년보호사건은 전체 청소년 범죄 발생률과 동일한 지표는 아니다. 포럼에서 대학 입시를 직접 다룬 것은 아니다.';
  expect(sourceContextIssue(original, scope)).toBeTruthy();
  expect(sourceContextIssue(copy!, scope)).toBeNull();
  expect(copy?.editorialCorrection?.correctedAt).toBe('2026-12-31');
  expect(copy?.automaticPublication).toEqual(original.automaticPublication);
  expect(matchesApprovedNews(copy!, original.slug)).toBe(true);
  expect(matchesApprovedNews(original, original.slug)).toBe(false);
  expect(reviewedCopy({ ...original, answer: '이후 바뀐 답변' })).toBeNull();
  expect(reviewedCopy({ ...original, slug: 'policy-brief-148977159' })).toBeNull();
});
