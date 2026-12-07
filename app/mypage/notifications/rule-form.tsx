"use client";

// ============================================================
// 맞춤 알림 규칙 생성/수정 폼 (클라이언트)
// ============================================================
// 5개 차원 (지역/연령/업종/혜택/가구형태) 체크박스 그룹 + 키워드 + 채널 선택
// "미리보기" 버튼으로 현재 규칙의 매칭 개수 표시
// ============================================================

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UpgradeCta } from "@/components/upgrade-cta";
import {
  PUBLIC_REGION_TAGS,
  AGE_TAGS,
  OCCUPATION_TAGS,
  BENEFIT_TAGS,
  HOUSEHOLD_TAGS,
} from "@/lib/tags/taxonomy";
import { formatRegionDisplay } from "@/lib/region-display";
import type { savedSearchAlertDraft } from "@/lib/alerts/saved-search";
import type { Tier } from "@/lib/subscription";

type Rule = {
  id: string;
  name: string;
  region_tags: string[];
  age_tags: string[];
  occupation_tags: string[];
  benefit_tags: string[];
  household_tags: string[];
  // Phase 1.5 income 매칭 (054). null 이면 매칭 무관.
  income_target: 'low' | 'mid_low' | 'mid' | 'any' | null;
  keyword: string | null;
  channels: string[];
  phone_number: string | null;
  is_active: boolean;
};

// 소득 매칭 옵션 — '' 이면 NULL 저장 (매칭 무관). any 는 정책 본문 '전 국민'
// 키워드와 매칭이라 사용자 필터로는 의미 약함 → UI 제외.
const INCOME_FILTER_OPTIONS = [
  { value: '', label: '소득 무관 (모든 정책)' },
  { value: 'low', label: '기초생활 (수급권자·의료급여 등)' },
  { value: 'mid_low', label: '차상위 (중위소득 60~80%)' },
  { value: 'mid', label: '중위소득 100~150%' },
] as const;

const INCOME_LABEL: Record<string, string> = {
  low: '기초생활',
  mid_low: '차상위',
  mid: '중위소득',
  any: '전 국민',
};

function formatRegionTagsForDisplay(tags: string[]): string {
  return Array.from(new Set(tags.map(formatRegionDisplay))).join(",");
}

export function shouldShowPreviewUpgradeCta(tier: Tier, previewTotal: number): boolean {
  return tier === "basic" && previewTotal > 0;
}

type Props = {
  tier: Tier;
  draft?: ReturnType<typeof savedSearchAlertDraft>;
  existingRules: Rule[];
  /** 카카오 알림톡 수신 동의 현재 상태 — 체크박스 활성화 조건 (tier + consent 둘 다 필요) */
  kakaoConsented: boolean;
  /** 카카오 알림톡 템플릿 승인일 (서버에서 KAKAO_TEMPLATE_APPROVED_AT 환경변수로 주입) */
  templateApprovedAt: string | null;
};

export function RuleForm({ tier, draft, existingRules, kakaoConsented, templateApprovedAt }: Props) {
  const router = useRouter();
  const [name, setName] = useState("내 맞춤 알림");
  const [regions, setRegions] = useState<string[]>(draft?.regionTags ?? []);
  const [ages, setAges] = useState<string[]>(draft?.ageTags ?? []);
  const [occupations, setOccupations] = useState<string[]>([]);
  const [benefits, setBenefits] = useState<string[]>(draft?.benefitTags ?? []);
  const [households, setHouseholds] = useState<string[]>([]);
  const [incomeTarget, setIncomeTarget] = useState<string>(""); // '' = NULL
  const [keyword, setKeyword] = useState(draft?.keyword ?? "");
  const [channels, setChannels] = useState<string[]>(["email"]);
  const [phone, setPhone] = useState("");
  const [preview, setPreview] = useState<{ total: number; samples: { id: string; title: string; source: string }[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const toggle = (arr: string[], setArr: (s: string[]) => void, val: string) => {
    setArr(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
    setPreview(null);
  };

  const body = {
    name: name.trim(),
    region_tags: regions,
    age_tags: ages,
    occupation_tags: occupations,
    benefit_tags: benefits,
    household_tags: households,
    income_target: incomeTarget || null,
    keyword: keyword.trim() || null,
    channels,
    phone_number: channels.includes("kakao") ? phone.trim() : null,
  };

  const runPreview = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/alert-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, action: "preview" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage(json.error || "미리보기 실패");
        return;
      }
      setPreview(json);
    } finally {
      setLoading(false);
    }
  };

  const saveRule = async () => {
    if (draft && ![regions, ages, benefits, occupations, households].some(values => values.length) && !keyword.trim() && !incomeTarget) {
      setMessage("신규 정책 알림에 사용할 조건을 하나 이상 선택해 주세요.");
      return;
    }
    if (channels.includes("kakao") && !phone.match(/^01[016789]-?\d{3,4}-?\d{4}$/)) {
      setMessage("카카오 알림톡 받을 휴대폰 번호를 정확히 입력해주세요.");
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/alert-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage(json.error || "저장 실패");
        return;
      }
      setMessage("알림 규칙이 등록되었어요. 이제 매일 오후 4시에 새 정책이 이메일로 발송됩니다.");
      setPreview(null);
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  const deleteRule = async (id: string) => {
    if (!confirm("이 알림 규칙을 삭제할까요?")) return;
    const res = await fetch(`/api/alert-rules/${id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
  };

  const toggleActive = async (rule: Rule) => {
    await fetch(`/api/alert-rules/${rule.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !rule.is_active }),
    });
    router.refresh();
  };

  return (
    <div className="space-y-8">
      {/* 기존 규칙 목록 */}
      {existingRules.length > 0 && (
        <section>
          <h2 className="text-lg font-bold mb-3">내 알림 규칙 ({existingRules.length}개)</h2>
          <div className="space-y-2">
            {existingRules.map((r) => (
              <div key={r.id} className="flex items-center justify-between border border-gray-200 rounded-xl p-4">
                <div>
                  <div className="font-semibold flex items-center gap-2">
                    {r.name}
                    {!r.is_active && <span className="text-[12px] bg-gray-100 text-gray-700 px-2 py-0.5 rounded font-medium">일시중지</span>}
                  </div>
                  <div className="text-[13px] text-gray-600 mt-1 leading-[1.5]">
                    {[
                      r.region_tags.length > 0 && `지역: ${formatRegionTagsForDisplay(r.region_tags)}`,
                      r.age_tags.length > 0 && `연령: ${r.age_tags.join(",")}`,
                      r.occupation_tags.length > 0 && `업종: ${r.occupation_tags.join(",")}`,
                      r.benefit_tags.length > 0 && `분야: ${r.benefit_tags.join(",")}`,
                      r.household_tags.length > 0 && `가구: ${r.household_tags.join(",")}`,
                      r.income_target && `소득: ${INCOME_LABEL[r.income_target] ?? r.income_target}`,
                    ].filter(Boolean).join(" · ") || "모든 정책"}
                  </div>
                </div>
                <div className="flex gap-2 text-sm">
                  <button onClick={() => toggleActive(r)} className="text-gray-600 underline">
                    {r.is_active ? "중지" : "재개"}
                  </button>
                  <button onClick={() => deleteRule(r.id)} className="text-red-600 underline">삭제</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 새 규칙 폼 */}
      <section className="border-t pt-8">
        <h2 className="text-lg font-bold mb-3">새 알림 규칙 추가</h2>
        {draft && (
          <p className="mb-4 text-sm text-grey-700">
            저장한 검색에서 가져온 조건을 확인해 주세요. 규칙을 저장하면 신규 정책 알림을 시작하며, 마감 알림은 저장함에서 따로 설정할 수 있어요.
            {draft.ignored.length > 0 && ` ${draft.ignored.join("·")} 조건은 자동으로 옮기지 못했어요.`}
          </p>
        )}

        <label className="block mb-4">
          <span className="text-sm font-semibold mb-1 block">이름</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
        </label>

        <TagGroup label="관심 지역 (비우면 전국)" tags={PUBLIC_REGION_TAGS} selected={regions}
          onToggle={(v) => toggle(regions, setRegions, v)} />
        <TagGroup label="관심 연령" tags={AGE_TAGS} selected={ages}
          onToggle={(v) => toggle(ages, setAges, v)} />
        <TagGroup label="업종·직업" tags={OCCUPATION_TAGS} selected={occupations}
          onToggle={(v) => toggle(occupations, setOccupations, v)} />
        <TagGroup label="혜택 분야 (주거·의료·문화 등)" tags={BENEFIT_TAGS} selected={benefits}
          onToggle={(v) => toggle(benefits, setBenefits, v)} />
        <TagGroup label="가구·개인 상태" tags={HOUSEHOLD_TAGS} selected={households}
          onToggle={(v) => toggle(households, setHouseholds, v)} />

        {/* Phase 1.5 income 매칭 — 정책 본문에서 추출한 income_target_level 정확 매칭 */}
        <label className="block mb-4">
          <span className="text-sm font-semibold mb-1 block">소득 분위 (선택)</span>
          <select
            value={incomeTarget}
            onChange={(e) => { setIncomeTarget(e.target.value); setPreview(null); }}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 bg-white"
          >
            {INCOME_FILTER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>

        <label className="block mb-4">
          <span className="text-sm font-semibold mb-1 block">추가 키워드 (선택)</span>
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="예: 전기차, 창업자금, 지원금"
            maxLength={100}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
        </label>

        <div className="mb-4">
          <span className="text-sm font-semibold mb-2 block">수신 채널</span>
          <div className="space-y-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={channels.includes("email")}
                onChange={(e) => setChannels(e.target.checked
                  ? Array.from(new Set([...channels, "email"]))
                  : channels.filter((c) => c !== "email"))} />
              <span>이메일 알림</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={tier !== "pro" || !kakaoConsented}
                checked={channels.includes("kakao")}
                onChange={(e) => setChannels(e.target.checked
                  ? Array.from(new Set([...channels, "kakao"]))
                  : channels.filter((c) => c !== "kakao"))} />
              <span className={tier !== "pro" || !kakaoConsented ? "text-gray-400" : ""}>
                카카오 알림톡
                {tier !== "pro" && <span className="ml-2 text-xs text-gray-500">(프로 플랜 전용)</span>}
                {tier === "pro" && !kakaoConsented && (
                  <span className="ml-2 text-xs text-gray-500">(수신 동의 필요)</span>
                )}
                {templateApprovedAt && (
                  <span className="ml-2 text-[12px] text-blue-600">
                    ✓ {templateApprovedAt} 카카오 승인 완료
                  </span>
                )}
              </span>
            </label>
            {tier === "pro" && !kakaoConsented && (
              <p className="text-[13px] text-gray-700 ml-6 leading-[1.6]">
                카카오 알림톡을 받으려면 먼저{" "}
                <Link href="/mypage#consents" className="text-blue-600 underline">
                  마이페이지 동의 관리
                </Link>{" "}
                에서 <strong>카카오 알림톡 수신</strong> 동의를 켜 주세요.
              </p>
            )}
            {/* PWA 푸시 채널 — 2026-05-27 Spec 3. 사용자 PWA 구독 + channels.push 둘 다 필요. */}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={channels.includes("push")}
                onChange={(e) =>
                  setChannels(
                    e.target.checked
                      ? Array.from(new Set([...channels, "push"]))
                      : channels.filter((c) => c !== "push"),
                  )
                }
              />
              <span>PWA 푸시</span>
              <span className="ml-1 text-[12px] text-gray-500">
                — 브라우저 알림 (구독 안 했으면{" "}
                <Link href="/mypage#account" className="text-blue-600 underline">
                  계정 탭
                </Link>
                에서 켜기)
              </span>
            </label>
          </div>
          {channels.includes("kakao") && (
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="010-1234-5678"
              className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2"
            />
          )}
        </div>

        <div className="flex gap-2">
          <button onClick={runPreview} disabled={loading}
            className="rounded-xl bg-gray-100 px-4 py-3 font-semibold">
            미리보기
          </button>
          <button onClick={saveRule} disabled={loading}
            className="flex-1 rounded-xl bg-blue-600 text-white px-5 py-3 font-semibold">
            알림 규칙 저장
          </button>
        </div>

        {message && (
          <div className="mt-4 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-900">{message}</div>
        )}

        {preview && (
          <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50 p-4">
            <div className="font-semibold text-blue-900 mb-2">
              현재 조건으로 매칭 중인 정책: <strong>{preview.total}건</strong>
            </div>
            {preview.samples.length > 0 && (
              <ul className="text-sm text-gray-700 list-disc list-inside space-y-1">
                {preview.samples.map((s) => (
                  <li key={s.id}>{s.title} <span className="text-gray-400">· {s.source}</span></li>
                ))}
              </ul>
            )}
            {shouldShowPreviewUpgradeCta(tier, preview.total) && (
              <div className="mt-4 border-t border-blue-100 pt-4">
                <p className="text-sm font-semibold text-blue-950">
                  이 조건에 맞는 새 정책을 카카오 알림톡으로 더 빠르게 받고 싶다면
                </p>
                <UpgradeCta currentTier="basic" source="notifications" />
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function TagGroup({
  label, tags, selected, onToggle,
}: {
  label: string;
  tags: readonly string[];
  selected: string[];
  onToggle: (v: string) => void;
}) {
  return (
    <div className="mb-4">
      <div className="text-sm font-semibold mb-2">{label}</div>
      <div className="flex flex-wrap gap-2">
        {tags.map((t) => {
          const on = selected.includes(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => onToggle(t)}
              className={`rounded-full px-3 py-1.5 text-sm border transition ${
                on
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
              }`}
            >
              {t}
            </button>
          );
        })}
      </div>
    </div>
  );
}
