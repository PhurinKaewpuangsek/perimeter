# 0005: Remove Lambda Reserved Concurrency to Keep the Pipeline Role Narrow

บันทึกย้อนหลังเมื่อ 3 ธ.ค. 2569 จากหลักฐานที่ลิงก์ด้านล่าง การตัดสินใจเกิดขึ้นเมื่อ 26 ต.ค. 2569 (เปิด Issue #171 และ merge PR #172 ในวันเดียวกัน)

Report reference: CS361 V7 report, section 3.2, decision D5

## Status
Accepted (supersedes the reserved concurrency part of PR [#168](https://github.com/PhurinKaewpuangsek/perimeter/pull/168))

## Context
PR [#168](https://github.com/PhurinKaewpuangsek/perimeter/pull/168) set `ReservedConcurrentExecutions` on four read Lambdas: `GetLocations` 10, `GetSchedules` 10, `GetGraph` 10, `GetRoute` 15, total 45. After it was merged, the `CD - Backend (SAM)` pipeline failed (run [40306813101](https://github.com/PhurinKaewpuangsek/perimeter/actions/runs/40306813101)). As recorded in Issue [#171](https://github.com/PhurinKaewpuangsek/perimeter/issues/171):
- the GitHub Actions OIDC role lacked `lambda:PutFunctionConcurrency`, so CloudFormation got 403 `AccessDenied`
- the rollback was also refused for lack of `lambda:DeleteFunctionConcurrency`, so the stack was left in `UPDATE_ROLLBACK_FAILED`

## Options considered
1. **Grant the pipeline role permission to manage Lambda concurrency.** Not taken. [docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md), section 4, records that under the project's IAM least-privilege rule the OIDC role is not given account-level rights to set or delete Lambda concurrency
   - การประเมินทางเลือกนี้แบบละเอียด: ไม่มีบันทึก
2. **Remove reserved concurrency from `template.yaml` and rely on API Gateway throttling plus caching.** Chosen.

## Decision
Remove `ReservedConcurrentExecutions` and the related parameters from `template.yaml` (PR [#172](https://github.com/PhurinKaewpuangsek/perimeter/pull/172)), so CloudFormation no longer needs the concurrency APIs. An admin ran "Continue update rollback" in the CloudFormation console to release the stack (Issue [#171](https://github.com/PhurinKaewpuangsek/perimeter/issues/171), Fix step 4).

Rationale as recorded:
- Keep the pipeline role within least privilege ([docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md), section 4).
- API Gateway throttling already limits load before it reaches Lambda, together with the cache tiers from [ADR 0004](0004-in-code-multi-tier-caching.md). Issue [#171](https://github.com/PhurinKaewpuangsek/perimeter/issues/171) states the throttling as read 100 rps and write 20 rps, the values set by PR [#168](https://github.com/PhurinKaewpuangsek/perimeter/pull/168). The current [template.yaml](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/template.yaml) on `main` has a single stage-wide setting (`/*`, method `*`) of 100 rps with burst 200, and [docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md) section 3 explains that API Gateway does not allow the wildcard resource `/*` with a specific method.

Follow-up on the same day: the first pipeline run after PR [#172](https://github.com/PhurinKaewpuangsek/perimeter/pull/172) (run [40315719078](https://github.com/PhurinKaewpuangsek/perimeter/actions/runs/40315719078)) still failed, on the API Gateway stage with `InvalidRequest`, because the per-method throttling settings from PR [#168](https://github.com/PhurinKaewpuangsek/perimeter/pull/168) paired the wildcard path with specific methods. PR [#174](https://github.com/PhurinKaewpuangsek/perimeter/pull/174) (closes Issue [#173](https://github.com/PhurinKaewpuangsek/perimeter/issues/173)) replaced them with one stage-wide setting, and the next run [40324431479](https://github.com/PhurinKaewpuangsek/perimeter/actions/runs/40324431479) passed. As a result the separate write limit of 20 rps is no longer in the template.

## Consequences / Trade-offs
- No per-function concurrency ceiling. Read and write functions share the account's unreserved concurrency pool, so one function can use quota shared with the others ([docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md), section 4).
- Load is bounded at the edge by API Gateway throttling and reduced by caching instead

## Evidence
- Failed run: [actions/runs/40306813101](https://github.com/PhurinKaewpuangsek/perimeter/actions/runs/40306813101)
- Run after PR #172, failed on the API Gateway stage: [actions/runs/40315719078](https://github.com/PhurinKaewpuangsek/perimeter/actions/runs/40315719078)
- Passing run after PR #174: [actions/runs/40324431479](https://github.com/PhurinKaewpuangsek/perimeter/actions/runs/40324431479)
- Throttling syntax fix: PR [#174](https://github.com/PhurinKaewpuangsek/perimeter/pull/174), Issue [#173](https://github.com/PhurinKaewpuangsek/perimeter/issues/173)
- Problem and fix plan: Issue [#171](https://github.com/PhurinKaewpuangsek/perimeter/issues/171)
- Fix: PR [#172](https://github.com/PhurinKaewpuangsek/perimeter/pull/172) (merged 26 ต.ค. 2569)
- Original setting: PR [#168](https://github.com/PhurinKaewpuangsek/perimeter/pull/168)
- Reasoning and former values: [docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md), section 4
