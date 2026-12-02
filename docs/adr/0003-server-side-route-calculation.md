# 0003: Calculate Routes in Lambda, Not in the Browser

บันทึกย้อนหลังเมื่อ 3 ธ.ค. 2569 จากหลักฐานที่ลิงก์ด้านล่าง การตัดสินใจเกิดขึ้นเมื่อ 24 ต.ค. 2569 (เปิด Issue #144) และ merge PR #161 เมื่อ 25 ต.ค. 2569

Report reference: CS361 V7 report, section 3.2, decision D3

## Status
Accepted (in use on `main` as `GET /api/route`, `functions/get-route`)

## Context
A route must be walkable at the time it is requested, and must avoid walkways or rooms that are temporarily closed (Issue [#144](https://github.com/PhurinKaewpuangsek/perimeter/issues/144), TC1 and TC2). Closures are stored in the `SmartFacultyGraph` table (see [ADR 0001](0001-separate-graph-table.md)).

## Options considered
1. **Calculate in the browser from a downloaded graph.** Listed as the alternative in the V7 report, section 3.2. Issue [#144](https://github.com/PhurinKaewpuangsek/perimeter/issues/144) does not discuss this option in detail
   - การเปรียบเทียบสองทางเลือกแบบละเอียด: ไม่มีบันทึก
2. **Lambda endpoint `GET /api/route`.** Chosen.

## Decision
Calculate the route on the server in Lambda (`GET /api/route?from=<id>&to=<location_id>&at=<ISO optional>`).

Rationale as recorded in Issue [#144](https://github.com/PhurinKaewpuangsek/perimeter/issues/144):
- The calculation runs on the server so that results match on every device and always use the latest closures.
- The algorithm (`findRoute`, Dijkstra on an undirected graph that skips closed nodes and edges at time `at`) is split into a pure module that does not touch AWS, so it is easy to test (`functions/get-route/route.mjs`).
- The Lambda is read-only on the Graph table.

## Consequences / Trade-offs
- Every route request makes a round trip to the `ap-southeast-1` region, measured with one sequential client and 40 samples per row (raw data in open PR [#240](https://github.com/PhurinKaewpuangsek/perimeter/pull/240)):

  | Run | Route | p50 (ms) | p95 (ms) | Errors |
  | :--- | :--- | ---: | ---: | ---: |
  | 2 ธ.ค. 2569 | same floor | 145.6 | 223.2 | 0 |
  | 2 ธ.ค. 2569 | cross floor | 140.8 | 220.5 | 0 |
  | 3 ธ.ค. 2569 (repeat) | same floor | 145.9 | 721.8 | 0 |
  | 3 ธ.ค. 2569 (repeat) | cross floor | 145.1 | 276.6 | 0 |

- Routing does not work without an internet connection (from the V7 report, section 3.2)
- Closures must reach `/api/route` within 30 seconds, so route responses are cached for at most 15 seconds in Lambda memory and 15 seconds over HTTP ([docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md), section 2)

## Evidence
- Decision and API contract: Issue [#144](https://github.com/PhurinKaewpuangsek/perimeter/issues/144)
- Implementation: PR [#161](https://github.com/PhurinKaewpuangsek/perimeter/pull/161), [functions/get-route/route.mjs](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/functions/get-route/route.mjs), [functions/get-route/index.mjs](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/functions/get-route/index.mjs)
- Unit tests: [functions/get-route/index.test.mjs](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/functions/get-route/index.test.mjs) (8 tests) and [functions/get-route/route.test.mjs](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/functions/get-route/route.test.mjs) (19 tests); the 3 ธ.ค. 2569 run is recorded in open PR [#241](https://github.com/PhurinKaewpuangsek/perimeter/pull/241), file `docs/v7-evidence/lambda-tests-2026-12-03.md`
- Latency script and raw results: open PR [#240](https://github.com/PhurinKaewpuangsek/perimeter/pull/240), files `loadtest/latency-sample.mjs`, `docs/v7-evidence/latency-sample-2026-12-02.json`, `docs/v7-evidence/latency-sample-2026-12-03.json`
