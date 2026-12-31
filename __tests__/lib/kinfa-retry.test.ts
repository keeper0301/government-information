// @vitest-environment node
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

const workflow = readFileSync(".github/workflows/collect.yml", "utf8").replaceAll("\r", "");
const script = workflow.split("        run: |\n")[1].replace(/^          /gm, "")
  .replaceAll("${{ matrix.source }}", "$TEST_SOURCE")
  .replaceAll("/tmp/response.json", "response.json");
const failure = { sourceCode: "kinfa", collected: 0, skipped: 0, errors: 0,
  error: "공공데이터 응답 오류 504 (1쪽, 포털 코드 05)" };

// 실제 요청과 대기는 하지 않고 예약 스크립트의 분기와 최종 종료 상태를 검사한다.
function simulate(row: object, status = 422, source = "kinfa", recover = false) {
  const dir = mkdtempSync(join(tmpdir(), "kinfa-test-"));
  try {
    const result = spawnSync(process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash", ["-s"], {
      cwd: dir, encoding: "utf8", timeout: 10000,
      env: { NODE_ENV: "test", PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, CRON_SECRET: "test",
        TEST_SOURCE: source, RESPONSE: JSON.stringify({total: 0, sources: {[source]: row}}) },
      input: `curl() {
        if [ "$attempt" = 2 ] && [ "${recover}" = true ]; then
          echo '{"total":1,"sources":{"kinfa":{"sourceCode":"kinfa","collected":1,"skipped":0,"errors":0}}}' > response.json
          echo 200
        else
          echo "$RESPONSE" > response.json
          echo ${status}
        fi
      }
      sleep() { echo "대기 $1"; }
      ${script}`,
    });
    if (result.error) throw result.error;
    return { attempts: result.stdout.match(/요청 [12] · HTTP/g)?.length, exit: result.status,
      waits: result.stdout.match(/대기 \d+/g) ?? [] };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it("서민금융 첫 쪽 시간 초과만 60초 뒤 한 번 재조회하고 두 번째 결과를 사용한다", () => {
  expect(simulate(failure, 422, "kinfa", true)).toEqual({ attempts: 2, exit: 0, waits: ["대기 60"] });
  expect(simulate(failure)).toEqual({ attempts: 2, exit: 1, waits: ["대기 60"] });
}, 20000);

it.each([{collected: 1}, {skipped: 1}, {errors: 1}, {sourceCode: "fsc"}, {error: failure.error.replace("1쪽", "2쪽")},
  {error: "요청 한도 오류 429"}, {error: failure.error.replace("05", "10")}, {collected: null}])(
  "처리 중이거나 불분명한 경우 추가 요청을 막는다 %j", change => {
    expect(simulate({...failure, ...change})).toEqual({attempts: 1, exit: 1, waits: []});
  });
it("서민금융의 저장 여부가 불명확한 서버 오류는 반복하지 않는다", () => {
  expect(simulate({}, 504).attempts).toBe(1);
  expect(simulate({}, 504, "fsc").waits).toEqual(["대기 20"]);
  expect(simulate({}, 504, "local-welfare").attempts).toBe(1);
}, 20000);
