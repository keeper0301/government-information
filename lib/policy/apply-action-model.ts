// 정책 상세 "신청 실행 카드" 뷰 모델.
// 저장 자료와 검증된 공식 공고만 사용한다. 금액·서류는 만들지 않는다.

import { cleanDescription } from "@/lib/utils";
import { isRicePeriod, riceNoticeSummary, ricePeriods } from "@/lib/policy/rice-notice-summary";
import { isDeepLink, sanitizeApplyUrl } from "@/lib/utils/apply-url";

export type ApplyRoute = "online" | "visit" | "phone" | "notice" | "contact" | "direct";

export type ApplyActionInput = {
  title: string;
  target: string | null;
  region: string | null;
  district: string | null;
  source: string | null;
  sourceUrl: string | null;
  updatedAt: string | null;
  eligibility: string | null;
  benefits: string | null;
  loanAmount: string | null;
  interestRate: string | null;
  applyMethod: string | null;
  applyUrl: string | null;
  applyStart: string | null;
  applyEnd: string | null;
  contactInfo: string | null;
  description: string | null;
  detailedContent: string | null;
  selectionCriteria: string | null;
  requiredDocuments: string | null;
  repaymentPeriod: string | null;
  dday: number | null;
  isClosed: boolean;
};

export type ApplyStep = {
  text: string;
  href?: string;
  external?: boolean;
};

export type ApplyPhone = {
  label: string;
  display: string;
  tel: string;
};

export type ApplyPrimary =
  | { type: "apply"; href: string; label: "공식 사이트에서 신청하기" }
  | { type: "alimtalk"; label: "신청 방법 알림톡 받기" }
  | { type: "source"; href: string; label: "공식 공고 보기" | "금융위 자료 보기" };

// 예전 상품 주소에서도 대표 상품의 발췌 화면으로 연결되므로 목적지 주소를 확인한다.
export function isLoanExcerpt(url: URL) {
  return url.origin === "https://www.keepioo.com" &&
    /^\/loan\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/source\/?$/.test(url.pathname);
}

export type ApplySecondary =
  | { type: "phone"; tel: string; label: "전화 문의"; display: string }
  | { type: "source"; href: string; label: "출처 보기" };

export type ApplyActionModel = {
  chips: string[];
  sourceLine: string;
  summary: {
    who: string;
    amount: string;
    when: { text: string; urgent: boolean };
    how: string;
  };
  route: ApplyRoute;
  steps: ApplyStep[];
  phone: ApplyPhone | null;
  trustSource: string;
  legalBasis: string | null;
  audience: "parent" | "self";
  primary: ApplyPrimary;
  secondary: ApplySecondary | null;
  contactAction: ApplySecondary | null;
  originalBody: string;
};

const MISSING_WHO = "공식 공고의 대상 조건";
const MISSING_AMOUNT = "공식 공고의 지원 내용";
const UNKNOWN_WHEN = "신청 기간 미확인 · 담당 기관에 문의하세요";
export const CONFIRM_STEP = "최종 조건은 공식 공고에서 한 번 더 확인하세요.";

const PHONE_RE = /(?:\(0\d{1,2}\)|0\d{1,2})[-\s.]?\d{3,4}[-\s.]?\d{4}|1[568]\d{2}[-\s.]?\d{4}/;

const PROXY_AUDIENCE = /노인|어르신|노년|고령|100세|영유아|아동|어린이|초등|중학생|고등학생|청소년|장애인|한부모/;
const SELF_AUDIENCE = /청년|대학생|직장|근로자|소상공인|자영업|신혼|구직|취업|창업|1인\s*가구/;

export function formatDotDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed.replace(/-/g, ".");
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  return formatted.replace(/-/g, ".");
}

// 신청 방법에서 임의의 번호를 뽑지 않고 공식 안내와 대조한 조합만 허용한다.
const loanContacts = [
  ["광주신용보증재단", "062-950-0011", /^광주신용보증재단 .*재단\(062-950-0011\)에/],
  ["전북신용보증재단", "1588-3833", /전북신용보증재단 지점\(1588-3833\)에/],
  ["부산신용보증재단", "051-860-6600", /부산신용보증재단\(051-860-6600\)에/],
] as const;

export function loanConsultation(input: ApplyActionInput): ApplyPhone | null {
  const method = input.applyMethod;
  if (!method || input.contactInfo?.trim() || input.isClosed || input.title.startsWith("[과거 상품]")) return null;
  // 협약 연도를 전화번호로 세지 않고, 여러 번호 중 하나를 임의로 선택하지 않는다.
  const numbers = method.replace(/\b20\d{2}년/g, "").match(/\d{2,4}(?:[-. ]\d{3,4}){1,2}|\d{4,}/g);
  if (numbers?.length !== 1) return null;
  if ((input.source === "서민금융진흥원" || input.source === "14개 취급은행") &&
      numbers[0] === "1397" && /^서민금융콜센터 1397(?:에서|로)\s/.test(method)) {
    return { label: "서민금융콜센터", display: "1397", tel: "tel:1397" };
  }
  for (const [label, display, pattern] of loanContacts) {
    if (input.source === label && numbers[0] === display && pattern.test(method)) {
      return { label, display, tel: "tel:" + display.replaceAll("-", "") };
    }
  }
  return null;
}

export function extractContactPhone(
  contact: string | null | undefined,
  sourceName: string,
): ApplyPhone | null {
  const text = cleanDescription(contact || "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const match = text.match(PHONE_RE);
  if (!match || match.index === undefined) return null;
  const display = match[0].replace(/[()]/g, "").replace(/\s+/g, "-").replace(/\.+/g, "-").replace(/-+/g, "-");
  const digits = display.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 11) return null;
  let label = text.slice(0, match.index).replace(/[\s:：·|\-–—/]+$/g, "").trim();
  if (label.length > 36) {
    const tail = label.slice(-36).trim();
    const space = tail.indexOf(" ");
    label = (space >= 0 ? tail.slice(space + 1) : tail).trim();
  }
  if (!label) label = sourceName;
  return { label, display, tel: `tel:${digits}` };
}

export function extractLegalBasis(...texts: Array<string | null | undefined>): string | null {
  const blob = texts.filter((value): value is string => Boolean(value && value.trim())).join("\n");
  if (!blob) return null;
  const patterns = [
    /「([^」]{2,40})」/g,
    /([가-힣][가-힣0-9·]{1,30}(?:조례|법률|시행령|시행규칙|훈령))/g,
  ];
  for (const pattern of patterns) {
    for (const match of blob.matchAll(pattern)) {
      const value = (match[1] || match[0]).replace(/\s+/g, " ").trim();
      if (value.length < 4 || value.length > 40) continue;
      if (!/(법|조례|시행령|시행규칙|훈령)/.test(value)) continue;
      return value;
    }
  }
  return null;
}

export function resolveAudience(text: string): "parent" | "self" {
  if (PROXY_AUDIENCE.test(text)) return "parent";
  if (SELF_AUDIENCE.test(text)) return "self";
  return "parent";
}

function sourceNameOf(source: string | null): string {
  const name = source?.trim();
  return name || "공식 기관";
}

function classifyRoute(input: {
  applyUrl: string | null;
  applyMethod: string | null;
  hasPhone: boolean;
  isClosed: boolean;
}): ApplyRoute {
  const method = input.applyMethod?.trim() ?? "";
  // 기업마당 공고와 복지로 사업 안내는 신청 방법을 설명하는 페이지입니다.
  if (input.applyUrl) {
    const url = new URL(input.applyUrl);
    if (/^(?:www\.)?bokjiro\.go\.kr$/.test(url.hostname)
      && url.pathname === "/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do") return "notice";
    if (/^(?:www\.)?bizinfo\.go\.kr$/.test(url.hostname)
      && url.pathname.endsWith("/selectSIIA200Detail.do")) return "notice";
  }
  const saysVisit = /방문|내방|창구|주민센터|행정복지센터|동\s*행정/.test(method);
  const saysPhone = /(?:전화|유선|콜센터)(?:로)?\s*(?:신청|접수)/.test(method) && !/불가|금지|않|없/.test(method);
  const hasApplyLink = Boolean(input.applyUrl && isDeepLink(input.applyUrl) && !input.isClosed);
  if (hasApplyLink && !saysVisit) return "online";
  if (saysVisit) return "visit";
  if (input.hasPhone && saysPhone) return "phone";
  if (input.hasPhone) return "contact";
  // 신청 경로가 불분명하면 임의로 방문을 권하지 않습니다.
  return "notice";
}

function splitMethod(method: string | null): string[] {
  const text = cleanDescription(method || "").trim();
  if (!text) return [];
  const lines = text
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:\d+[\.\)]|[①②③④]|[-•])\s*/, "").trim())
    .filter(Boolean);
  if (lines.length >= 2) return lines.slice(0, 4);
  const sentences = text
    .split(/(?<=(?:다|요)\.)\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 2);
  if (sentences.length >= 2) return sentences.slice(0, 4);
  return [text];
}

export function projectDeadlines(url: string | null, description: string | null, start: string | null, end: string | null) {
  if (isRicePeriod(url, start, end)) return ricePeriods;
  // 기업마당 원문에 두 기한이 명시되고 마지막 날짜가 저장값과 일치할 때만 구분한다.
  if (!url?.startsWith("https://www.bizinfo.go.kr/") || !description || !end) return null;
  const pair = description.match(/(\d{4}\.\d{1,2}\.\d{1,2})\.\([월화수목금토일]\),\s*([01]\d:[0-5]\d)까지,\s*환경R&D사업화 촉진 과제의 경우\s*(\d{4}\.\d{1,2}\.\d{1,2})\.\([월화수목금토일]\),\s*([01]\d:[0-5]\d)까지/);
  if (!pair) return null;
  const normalize = (date: string) => date.split(".").map(part => part.padStart(2, "0")).join(".");
  const general = normalize(pair[1]);
  const special = normalize(pair[3]);
  const opening = formatDotDate(start);
  if ((opening && opening > general) || general >= special || special !== formatDotDate(end)) return null;
  const prefix = opening ? opening + "부터 · " : "";
  return prefix + "일반 과제 " + general + " " + pair[2] + " · 환경R&D사업화 촉진 과제 " + special + " " + pair[4];
}

function buildWhen(input: ApplyActionInput): { text: string; urgent: boolean } {
  const periods = projectDeadlines(input.sourceUrl, input.description, input.applyStart, input.applyEnd);
  // 저장된 첫 분기 마감으로 하반기까지 마감됐다고 표시하지 않습니다.
  if (periods === ricePeriods) return { text: periods, urgent: false };
  if (periods) return { text: (input.isClosed ? "마감됨 · " : "") + periods, urgent: true };
  if (input.isClosed) {
    const end = formatDotDate(input.applyEnd);
    return { text: end ? `마감됨 · ${end}` : "마감됨", urgent: true };
  }
  if (input.dday !== null && input.dday <= 7) {
    return { text: `D-${input.dday}`, urgent: true };
  }
  const start = formatDotDate(input.applyStart);
  const end = formatDotDate(input.applyEnd);
  if (start && end) return { text: `${start} ~ ${end}`, urgent: false };
  if (end) return { text: `${end} 마감`, urgent: false };
  if (start) return { text: `${start}부터`, urgent: false };
  return { text: UNKNOWN_WHEN, urgent: false };
}

function firstLine(value: string | null | undefined): string {
  const text = cleanDescription(value || "").replace(/\s+/g, " ").trim();
  return text;
}

function buildAmount(input: ApplyActionInput): string {
  const benefit = firstLine(input.benefits);
  const loan = firstLine(input.loanAmount);
  const rate = firstLine(input.interestRate);
  const head = benefit || loan;
  if (!head && !rate) return MISSING_AMOUNT;
  if (head && rate && !head.includes(rate)) return `${head} · 금리 ${rate}`;
  return head || `금리 ${rate}`;
}

// 은행동행론의 두 줄짜리 검수 안내만 상담처, 금리 주의사항 순서로 읽는다.
function orderedMethod(input: ApplyActionInput) {
  const method = input.applyMethod;
  if (input.source !== "신용회복위원회" || input.title !== "은행동행론 (신용회복위원회)" || !method) return method;
  const lines = method.trim().split(/\r?\n/).map(line => line.trim());
  if (lines.length !== 2 || lines[0] !== "금리 유형은 신용회복위원회에 확인하세요." ||
    !lines[1].startsWith("신용회복위원회 (문의: 채무상담 대표번호 1375,")) return method;
  return lines.reverse().join("\n");
}

// 빈 기호나 항목명만 첫 줄에 남은 경우에만 요약과 절차를 다시 구성한다.
function repairMethod(method: string | null, end: string | null) {
  if (!method) return null;
  // 줄바꿈 정리 전에 번호와 항목명이 모두 일치하는 방문 안내만 분리한다.
  const visitForm = method.trim().match(/^방문 신청 절차\s*[:：]\s*1\.\s*신청방법\s*[:：]\s*([가-힣.· ]{1,80}?)\s+2\.\s*신청서류\s*[-:：]\s*([\s\S]+?)\s+3\.{1,2}\s*지급방법\s*[:：]\s*([\s\S]+)$/);
  if (visitForm && /(?:사무소|군청|시청|주민센터|행정복지센터)$/.test(visitForm[1])) {
    const how = visitForm[1] + " 방문 신청";
    const documents = visitForm[2].replace(/\s+/g, " ").trim();
    const payment = visitForm[3].replace(/\s+/g, " ").trim();
    return { how, method: [how, "신청서류: " + documents, "지급방법: " + payment].join("\n") };
  }
  const lines = cleanDescription(method).split(/\n+/).map(line => line.trim()).filter(Boolean);
  const heading = /^[○□▶●※•\s-]*(?:(?:신청|접수)(?:\s*(?:방법|절차|안내|기간|자격))?|제출서류|문의처|지원내용)?[\s:：]*$/;
  if (!lines.length || !heading.test(lines[0])) return null;
  const confirm = "신청 방법과 현재 접수 여부는 담당 기관에 확인하세요.";
  const fallback = { how: confirm, method: confirm };
  // 확정된 마감일 없이 원문에 일정이 남아 있으면 과거 접수처를 현재 절차로 안내하지 않는다.
  if (!end && lines.some(line => /(?:신청|접수|모집)\s*기간/.test(line)) && /\d{1,4}\s*[년월./-]\s*\d/.test(method))
    return fallback;
  const label = /^(?:(?:신청|접수)\s*(?:방법|장소)|접수처)\s*[:：]\s*/;
  const details = lines.map(line => line.replace(/^[○□▶●•]\s*/, ""))
    .filter(line => !heading.test(line.replace(label, "")));
  const explicit = details.find(line => label.test(line))?.replace(label, "");
  // 육아용품 공고의 기간 칸에는 날짜 대신 방문처가 있다. 서류 목록은 원문에서 유지한다.
  const visit = details.find(line => /^신청기간:\s*주소지 관할 주민센터 방문신청(?:\s+-\s+구비서류|$)/.test(line));
  if (!explicit && visit) {
    const how = visit.replace(/^신청기간:\s*/, "").split(/\s+-\s+구비서류/)[0];
    return { how, method: details.map(line => line === visit ? how : line).join("\n") };
  }
  const how = explicit
    || details.find(line => !line.includes(":") && /(?:대상자 접수|방문 신청|온라인 신청|이메일 접수)$/.test(line));
  return how ? { how, method: details.join("\n") } : fallback;
}

function buildHow(applyMethod: string | null, route: ApplyRoute): string {
  const method = cleanDescription(applyMethod || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .find(Boolean);
  if (method) return method;
  if (route === "notice") return "공식 공고에서 신청 방법 확인";
  if (route === "online") return "공식 사이트에서 신청";
  return "담당 기관에 신청 방법 문의";
}

function buildSteps(input: {
  route: ApplyRoute;
  applyUrl: string | null;
  applyMethod: string | null;
}): ApplyStep[] {
  if (input.route === "direct") return [{ text: cleanDescription(input.applyMethod).trim() }];
  if (input.route === "contact" && !input.applyMethod?.trim()) return [{ text: "담당 기관에 신청 방법 문의" }];
  if (input.route === "notice") {
    // 공고 마지막의 접수처와 유의사항까지 전달합니다.
    const lines = cleanDescription(input.applyMethod).split(/\n+/).map(line => line.trim()).filter(Boolean);
    return (lines.length ? lines : ["공식 공고에서 신청 방법 확인"]).map(text => ({ text }));
  }
  const methodSteps = splitMethod(input.applyMethod);
  const steps: ApplyStep[] = [];
  if (input.route === "online" && input.applyUrl) {
    steps.push({ text: "공식 사이트에서 신청하기", href: input.applyUrl, external: true });
  }

  for (const line of methodSteps) {
    if (steps.length >= 4) break;
    if (steps.some((step) => step.text === line)) continue;
    steps.push({ text: line });
  }
  if (steps.length < 2) steps.push({ text: CONFIRM_STEP });
  return steps.slice(0, 4);
}

function normalizeParagraph(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function buildOriginalBody(parts: Array<string | null | undefined>, covered: string[]): string {
  const paragraphs = parts
    .map((part) => cleanDescription(part || "").trim())
    .filter(Boolean)
    .flatMap((part) => part.split(/\n{2,}/))
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const displayed = new Set(covered.map(normalizeParagraph).filter(Boolean));
  const coveredNorms = [...displayed].filter((value) => value.length >= 8);
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const paragraph of paragraphs) {
    const norm = normalizeParagraph(paragraph);
    if (!norm || seen.has(norm)) continue;
    // 절차를 줄별로 이미 보여줬더라도 한 줄이라도 새 조건이 있으면 문단을 남긴다.
    if (paragraph.includes("\n") && paragraph.split("\n").every(line => displayed.has(normalizeParagraph(line)))) continue;
    const duplicated = coveredNorms.some((coveredText) => {
      if (coveredText === norm) return true;
      if (norm.length < 20 || coveredText.length < 20) return false;
      // 요약이 문단의 일부일 때 자격·금리·보증료까지 지우지 않는다.
      return coveredText.includes(norm);
    });
    if (duplicated) continue;
    seen.add(norm);
    kept.push(paragraph);
  }
  return kept.join("\n\n");
}

function buildChips(input: ApplyActionInput): string[] {
  const chips: string[] = [];
  const target = input.target?.trim();
  if (target) chips.push(target);
  const region = input.region?.trim() || "";
  const district = input.district?.trim() || "";
  let place = "";
  if (region && district && !region.includes(district)) place = `${region} ${district}`;
  else place = region || district;
  if (place) chips.push(place);
  return chips;
}

export function buildApplyActionModel(input: ApplyActionInput): ApplyActionModel {
  const sourceName = sourceNameOf(input.source);
  const applyUrl = sanitizeApplyUrl(input.applyUrl);
  const sourceUrl = sanitizeApplyUrl(input.sourceUrl);
  const phone = extractContactPhone(input.contactInfo, sourceName);
  const originalRoute = classifyRoute({
    applyUrl,
    applyMethod: input.applyMethod,
    hasPhone: Boolean(phone),
    isClosed: input.isClosed,
  });
  // 일부 신청자만 면제되거나 추가 신청이 필요한 공고는 일반 절차를 유지한다.
  const method = input.applyMethod?.trim() ?? "";
  const instruction = method.replace(/^신청 주체와 절차:\s*/, "");
  const direct = /^(?:직접 지원\(별도 신청사항 없음\)|별도 신청 없음 \(방문 신청 불필요\))\.?$/.test(method)
    || (/^[^.\n]*별도 신청 없이 [^.\n]*(?:(?:지원|선정|선별|지급|정산|면제|제공|결정)합니다|이뤄집니다|자동 가입|직접 지원한다고 안내|직접 지원하는 사업으로 안내)/.test(instruction)
      && !instruction.replace("별도 신청 없이", "").includes("신청"));
  const route = direct ? "direct" : originalRoute;
  const rice = isRicePeriod(input.sourceUrl, input.applyStart, input.applyEnd) ? riceNoticeSummary() : null;
  const who = rice?.who ?? (firstLine(input.eligibility) || firstLine(input.target) || MISSING_WHO);
  const amount = rice?.amount ?? buildAmount(input);
  const when = buildWhen(input);
  const repaired = repairMethod(input.applyMethod, input.applyEnd);
  const applyMethod = repaired?.method ?? orderedMethod(input);
  const how = rice?.how ?? repaired?.how ?? buildHow(applyMethod, route);
  const steps = rice?.steps ?? buildSteps({ route, applyUrl, applyMethod });
  const updated = formatDotDate(input.updatedAt);
  const sourceLine = updated
    ? `출처: ${sourceName} · 자료 갱신 ${updated}`
    : `출처: ${sourceName}`;
  const legalBasis = extractLegalBasis(
    input.selectionCriteria,
    input.description,
    input.detailedContent,
    input.title,
  );
  const audience = resolveAudience([input.target, input.title, input.eligibility].filter(Boolean).join(" "));

  const sourceHref = sourceUrl || applyUrl;
  const primary: ApplyPrimary = !input.isClosed && route === "online" && applyUrl
    ? { type: "apply", href: applyUrl, label: "공식 사이트에서 신청하기" }
    : (input.isClosed || originalRoute === "notice" || (direct && originalRoute === "online")) && sourceHref
      ? { type: "source", href: sourceHref, label: isLoanExcerpt(new URL(sourceHref)) ? "금융위 자료 보기" : "공식 공고 보기" }
      : { type: "alimtalk", label: "신청 방법 알림톡 받기" };

  let secondary: ApplySecondary | null = null;
  if (phone) {
    secondary = { type: "phone", tel: phone.tel, label: "전화 문의", display: `${phone.label} ${phone.display}`.trim() };
  } else if (sourceHref && !(primary.type === "source" && primary.href === sourceHref)) {
    secondary = { type: "source", href: sourceHref, label: "출처 보기" };
  }

  const contactAction: ApplySecondary | null = phone
    ? { type: "phone", tel: phone.tel, label: "전화 문의", display: `${phone.label} ${phone.display}`.trim() }
    : sourceHref
      ? { type: "source", href: sourceHref, label: "출처 보기" }
      : null;

  const originalBody = buildOriginalBody(
    [
      input.description,
      input.detailedContent,
      input.selectionCriteria,
      input.requiredDocuments,
      input.repaymentPeriod ? `상환 조건: ${input.repaymentPeriod}` : null,
      input.contactInfo,
      input.applyMethod,
    ],
    [who, amount, how, when.text, ...steps.map((step) => step.text), phone?.display || ""],
  );

  return {
    chips: buildChips(input),
    sourceLine,
    summary: { who, amount, when, how },
    route,
    steps,
    phone,
    trustSource: sourceName,
    legalBasis,
    audience,
    primary,
    secondary,
    contactAction,
    originalBody,
  };
}
