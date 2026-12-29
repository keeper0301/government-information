"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { ApplyActionDetail } from "@/components/policy/apply-action-detail";

type Props = ComponentProps<typeof ApplyActionDetail> & { closesAt: number };

// 저장된 화면을 다시 열거나 앱이 잠들었다가 돌아온 경우도 실제 시각으로 갱신한다.
export function TimedApplyDetail({ closesAt, ...props }: Props) {
  const [closed, setClosed] = useState(props.isClosed);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function check() {
      clearTimeout(timer);
      const left = closesAt - Date.now();
      setClosed(props.isClosed || left <= 0);
      if (!props.isClosed && left > 0) timer = setTimeout(check, Math.min(left, 86_400_000));
    }
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, [closesAt, props.isClosed]);
  return <ApplyActionDetail {...props} appClosesAt={closesAt} isClosed={closed} dday={closed ? null : props.dday} />;
}
