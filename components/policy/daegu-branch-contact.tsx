"use client";

import { useState } from "react";
import { PhoneClickLink } from "@/components/analytics/phone-click-link";

// 대구신용보증재단 행정구역별 관할 영업점 안내 기준. 묶음 지역은 아래에서 한 번 더 선택한다.
const phones = {
  동지점: "053-982-7500", 서지점: "053-571-2500", 남지점: "053-473-2600",
  북지점: "053-601-5255", 중앙지점: "053-256-0300", 수성지점: "053-744-6500",
  달서남지점: "053-639-4343", 달서북지점: "053-560-6400",
};
type Branch = keyof typeof phones;
const districts: Record<string, Branch | Record<string, Branch>> = {
  중구: "중앙지점", 동구: "동지점", 서구: "서지점", 남구: "남지점", 북구: "북지점", 수성구: "수성지점",
  달서구: {
    갈산동: "달서북지점", 감삼동: "달서북지점", 대곡동: "달서남지점", 대천동: "달서남지점",
    도원동: "달서남지점", 두류동: "달서북지점", 본동: "달서남지점", 본리동: "달서북지점",
    상인동: "달서남지점", 성당동: "달서북지점", 송현동: "남지점", 신당동: "달서북지점",
    용산동: "달서북지점", 월성동: "달서남지점", 월암동: "달서남지점", 유천동: "달서남지점",
    이곡동: "달서북지점", 장기동: "달서북지점", 장동: "달서북지점", 진천동: "달서남지점",
    파호동: "달서북지점", 호림동: "달서북지점", 호산동: "달서북지점",
  },
  달성군: {
    가창면: "남지점", 구지면: "달서남지점", 논공읍: "달서남지점", 다사읍: "달서북지점",
    옥포읍: "달서남지점", 유가읍: "달서남지점", 하빈면: "달서북지점", 현풍읍: "달서남지점", 화원읍: "달서남지점",
  },
  군위군: "북지점",
};

const field = "mt-1 w-full min-h-12 rounded-xl border border-slate-400 bg-white px-3 text-base text-slate-900";

export function DaeguBranchContact({ programId, sourcePage }: { programId: string; sourcePage: string }) {
  const [district, setDistrict] = useState("");
  const [town, setTown] = useState("");
  const area = districts[district];
  const branch = typeof area === "string" ? area : area?.[town];
  const phone = branch && phones[branch];

  return (
    <section className="mt-5 rounded-2xl bg-slate-50 p-4 text-slate-900">
      <h3 className="font-bold">대구신용보증재단 관할 지점 찾기</h3>
      <p className="mt-1 text-sm">사업장 주소를 기준으로 선택하세요.</p>
      <label className="mt-3 block text-sm font-semibold">
        구·군
        <select className={field} value={district} onChange={event => {
          setDistrict(event.target.value);
          setTown("");
        }}>
          <option value="">구·군 선택</option>
          {Object.keys(districts).map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      {area && typeof area !== "string" && (
        <label className="mt-3 block text-sm font-semibold">
          읍·면·동
          <select className={field} value={town} onChange={event => setTown(event.target.value)}>
            <option value="">읍·면·동 선택</option>
            {Object.keys(area).map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
      )}
      <div aria-live="polite">
        {phone && <PhoneClickLink programId={programId} programTable="loan_programs" sourcePage={sourcePage}
          href={"tel:" + phone.replaceAll("-", "")}
          className="mt-4 flex min-h-12 flex-wrap items-center justify-center gap-x-2 rounded-xl bg-blue-700 p-3 font-semibold text-white">
          <span>{branch} 전화 문의</span><span>{phone}</span>
        </PhoneClickLink>}
      </div>
      <a className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-blue-800 underline"
        href="https://www.dgsinbo.or.kr/page/10034/10144.tc" target="_blank" rel="noopener noreferrer">
        주소가 없거나 불확실하면 재단 영업점 안내 보기
      </a>
    </section>
  );
}
