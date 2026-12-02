# 0002: DynamoDB On-Demand Instead of RDS for V2 Data

บันทึกย้อนหลังเมื่อ 3 ธ.ค. 2569 จากหลักฐานที่ลิงก์ด้านล่าง การตัดสินใจเกิดขึ้นเมื่อ ไม่พบวันที่แน่ชัด บันทึกแรกที่พบคือเอกสารประมาณการค่าใช้จ่ายลงวันที่ 31 ส.ค. 2569 (PR #41) และตาราง DynamoDB ตารางแรกเข้า `template.yaml` เมื่อ 9 ก.ย. 2569 (PR #58)

Report reference: CS361 V7 report, section 3.2, decision D1

## Status
Accepted (in use on `main`; all tables are `PAY_PER_REQUEST`)

## Context
V2 needs to store locations and editable schedules, and must handle users arriving at the same time around class changes, within the AWS Learner Lab budget and Free Tier.

- The cost estimate states that real cloud cost comes from services billed per hour, not from the number of users, and that DynamoDB on-demand bills per read/write request rather than per hour the machine is up ([docs/aws-cost-estimate.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/aws-cost-estimate.md)).
- Issue [#88](https://github.com/PhurinKaewpuangsek/perimeter/issues/88) frames the same concerns: spiky traffic at class transitions, connection pooling overhead for Lambda, room/schedule lookup latency, access-pattern complexity (GSI vs relational query) and idle-time cost.

## Options considered
1. **Amazon RDS (PostgreSQL or MariaDB) with RDS Proxy.** Listed as the alternative in Issue [#88](https://github.com/PhurinKaewpuangsek/perimeter/issues/88). The cost estimate lists "RDS PostgreSQL instead of DynamoDB" as a rejected option at about 12 to 15 USD per month, because the database stays up 24 hours.
2. **Amazon DynamoDB on-demand (`PAY_PER_REQUEST`).** Chosen.

## Decision
Store locations and schedules in DynamoDB tables with on-demand billing.

Rationale as recorded:
- On-demand billing charges per request, with no cost for hours with no users ([docs/aws-cost-estimate.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/aws-cost-estimate.md)).
- The main reads are a whole-set read or a read by room key, with no joins. The DynamoDB audit in [docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md) (section 6) shows `SmartFacultyLocations` read by Scan (131 items) and `SmartFacultySchedules` read by Query on `room_code`.
- Lambda calls DynamoDB over HTTPS without a connection pool; Issue [#88](https://github.com/PhurinKaewpuangsek/perimeter/issues/88) contrasts "Stateless HTTPS API" with the RDS TCP connection limit and the need for RDS Proxy.

## Consequences / Trade-offs
- Conditional or partial-match search has to be done in code. Issue [#88](https://github.com/PhurinKaewpuangsek/perimeter/issues/88) names the DynamoDB limit for reverse/keyword search as a point to evaluate.
- Reading a whole table gets more expensive as data grows to several buildings (from the V7 report, section 3.2)
- The decision was not validated by a benchmark: Issue [#88](https://github.com/PhurinKaewpuangsek/perimeter/issues/88) was opened on 6 ต.ค. 2569 to compare DynamoDB with RDS (50 to 100 VUs, p50/p95 latency, cost table) and was closed the same day with all task checkboxes unticked
- ผลทดสอบเปรียบเทียบ DynamoDB กับ RDS: ไม่มีบันทึก
- The decision therefore rests on cost and data-shape reasoning, not on measured comparison

## Evidence
- Cost estimate with the rejected RDS option (about 12 to 15 USD per month): [docs/aws-cost-estimate.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/aws-cost-estimate.md), added in PR [#41](https://github.com/PhurinKaewpuangsek/perimeter/pull/41) (merged 31 ส.ค. 2569)
- First DynamoDB table in IaC: PR [#58](https://github.com/PhurinKaewpuangsek/perimeter/pull/58) (commit on 9 ก.ย. 2569)
- Benchmark issue closed without results: Issue [#88](https://github.com/PhurinKaewpuangsek/perimeter/issues/88)
- Billing mode audit (all tables `PAY_PER_REQUEST`): [docs/scale-readiness.md](https://github.com/PhurinKaewpuangsek/perimeter/blob/main/docs/scale-readiness.md)
- V7 cost estimate (open PR at time of writing, not yet on `main`): PR [#242](https://github.com/PhurinKaewpuangsek/perimeter/pull/242), file `docs/v7-evidence/aws-pricing-calculator-2026-12-03.md`
