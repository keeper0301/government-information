"use client";

export function NewsResultsLink() {
  // 같은 화면의 결과로만 이동합니다. 뒤로 가기 기록이나 광고 요청을 추가하지 않습니다.
  return <a href="#news-results" onClick={event => {
    const results = document.getElementById("news-results");
    if (!results || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    results.focus({ preventScroll: true });
    results.scrollIntoView({ block: "start" });
  }} className="inline-flex min-h-11 items-center px-3 font-semibold text-blue-700 underline md:hidden">검색 결과 바로가기 ↓</a>;
}
