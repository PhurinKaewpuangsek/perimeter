# 0004: Multi-Tier Caching in Code Instead of an API Gateway Cache Cluster

บันทึกย้อนหลังเมื่อ 3 ธ.ค. 2569 จากหลักฐานที่ลิงก์ด้านล่าง การตัดสินใจเกิดขึ้นเมื่อ 26 ต.ค. 2569 (merge PR #168 ที่ปิด Issue #149)

Report reference: CS361 V7 report, section 3.2, decision D4

## Status
Accepted, amended on 26 ต.ค. 2569 by PR [#184](https://github.com/PhurinKaewpuangsek/perimeter/pull/184) (`fresh=1` cache bypass)

## Context
Each time a user opens `/map`, the web app reads three full data sets (`/api/locations`, `/api/schedules`, `/api/graph`), about 275 KB raw or 23.5 KB gzip, although the data changes rarely ([docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md), section 1). Issue [#149](https://github.com/PhurinKaewpuangsek/perimeter/issues/149) set the goal of preparing the system for many users at once, with the constraint that a new closure must affect `/api/route` within 30 seconds and that write routes and results that depend on the Authorization header must not be cached.

## Options considered
1. **API Gateway cache cluster (`CacheClusterEnabled: true`).** Issue [#149](https://github.com/PhurinKaewpuangsek/perimeter/issues/149) asked to check first whether Learner Lab allows it. [docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md) records an hourly charge (about 0.020 USD per hour, minimum about 14 USD per month) and that the Learner Lab account cannot create the cluster.
2. **Three cache tiers in code.** Chosen:
   - in-memory cache inside the Lambda container
   - HTTP `Cache-Control` headers returned by Lambda
   - in-flight request deduplication, module memory cache and retry with backoff and jitter in the web app

## Decision
Use the three tiers in code (PR [#168](https://github.com/PhurinKaewpuangsek/perimeter/pull/168)). TTLs as recorded in [docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md), section 2:

| Endpoint | Lambda memory TTL | `Cache-Control` |
| :--- | :---: | :--- |
| `GET /api/locations` | 60 s | `public, max-age=60, stale-while-revalidate=30` |
| `GET /api/schedules` | 60 s | `public, max-age=60, stale-while-revalidate=30` |
| `GET /api/graph` | 15 s | `public, max-age=15` |
| `GET /api/route` | 15 s (topology) | `public, max-age=15` |

Reason: no hourly cost, while option 1 costs about 14 USD per month and cannot be enabled in Learner Lab.

## Consequences / Trade-offs
- In the worst case users can see stale locations and schedules for about 150 seconds: the 60 second Lambda memory cache stacks with the browser `max-age=60` and `stale-while-revalidate=30` (from the TTL table above). Exploratory E2E testing found this as BUG-02: after a mutation, `reload(true)` reused the browser `max-age=60` cache and the warm Lambda memory cache for up to 60 seconds (Issue [#176](https://github.com/PhurinKaewpuangsek/perimeter/issues/176), PR [#184](https://github.com/PhurinKaewpuangsek/perimeter/pull/184)).
- PR [#184](https://github.com/PhurinKaewpuangsek/perimeter/pull/184) added the `fresh=1` parameter: the web app sends it with a no-store fetch, and the get-schedules and get-locations functions then bypass the memory cache and answer with a no-store header, so the cache is used less (V7 report, section 5.6)
- Latency of cached vs bypassed reads was measured on 2 and 3 ธ.ค. 2569 (raw data in open PR [#240](https://github.com/PhurinKaewpuangsek/perimeter/pull/240)); for example `/api/locations` p50 was 164.6 ms bypassed and 160.7 ms cached on 2 ธ.ค. 2569

## Evidence
- Goal and constraints: Issue [#149](https://github.com/PhurinKaewpuangsek/perimeter/issues/149)
- Implementation: PR [#168](https://github.com/PhurinKaewpuangsek/perimeter/pull/168)
- Cache cluster cost and Learner Lab limit, TTL table: [docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md)
- BUG-02 and the `fresh=1` fix: Issue [#176](https://github.com/PhurinKaewpuangsek/perimeter/issues/176), PR [#184](https://github.com/PhurinKaewpuangsek/perimeter/pull/184), [docs/testing/e2e-session-log.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/testing/e2e-session-log.md)
- Latency and page request measurements: open PR [#240](https://github.com/PhurinKaewpuangsek/perimeter/pull/240), files `docs/v7-evidence/latency-sample-2026-12-0{2,3}.json` and `docs/v7-evidence/page-cache-sample-2026-12-0{2,3}.json`
