import { it, expect } from "vitest";
import { calendarEvents } from "@/lib/calendar-events";

const main = {id:"주", title:"공공근로", source:"여주시", apply_start:"2026-12-21", apply_end:"2026-12-29"};
const alias = {...main,id:"옛",duplicate_of_id:main.id};
const read = (rows: Parameters<typeof calendarEvents>[0]) =>
  calendarEvents(rows, "welfare", "2026-12-01", "2026-12-31");

it("옛 주소가 먼저 와도 대표 일정만 표시하고 동명 타 사업은 남긴다",()=>{
  expect(read([alias,main,{...main,id:"다른"}]).map(e=>e.programId)).toEqual(["주","주","다른","다른"]);
});
it("옛 주소에만 있는 일정은 보존하고 같은 날의 시작과 마감은 구분한다",()=>{
  expect(read([{...main,apply_end:null},alias]).map(e=>e.date).sort()).toEqual(["2026-12-21","2026-12-29"]);
  expect(read([alias,{...alias,id:"옛2"}])).toHaveLength(2);
  expect(read([{...main,apply_end:main.apply_start}])).toHaveLength(2);
  expect(read([{...main,apply_end:"2027-01-01"}])).toHaveLength(1);
});
