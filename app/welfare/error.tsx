"use client";

import Link from "next/link";

export default function WelfareError({ reset }: { reset: () => void }) {
  return <main className="mx-auto max-w-content px-6 pt-28 pb-20">
    <h1 className="mb-4 text-2xl font-bold">지원사업 정보를 불러오지 못했습니다</h1>
    <p className="mb-6">인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p>
    <div className="flex flex-wrap items-center gap-4">
      <button type="button" onClick={reset} className="min-h-12 rounded-xl bg-blue-700 px-5 font-semibold text-white">다시 시도</button>
      <Link href="/" className="inline-flex min-h-12 items-center text-blue-700 underline">홈으로 돌아가기</Link>
    </div>
  </main>;
}
