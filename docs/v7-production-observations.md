# V7 production observations (read-only), 3 ธันวาคม 2569

หลักฐานนี้อ่านจากบัญชี AWS จริงของ stack `torch-v2` ใน ap-southeast-1 เมื่อ 3 ธ.ค. 2569 ด้วยคำสั่งอ่านอย่างเดียว ไม่มีการเขียนหรือแก้ค่าใด ๆ บน Production

ใช้ประกอบรายงาน V7 หัวข้อ Architecture, Access Control, Operations และ Cost และแผนภาพ [perimeterV7_architecture_final.drawio.png](perimeterV7_architecture_final.drawio.png)

## Access control ที่ API Gateway ใช้จริง

คำสั่ง: `aws apigateway get-resources --rest-api-id <api> --embed methods` (ไม่นับ OPTIONS)

| Authorization | Method และ path |
|---|---|
| NONE (สาธารณะ) | GET `/api/locations`, GET `/api/schedules`, GET `/api/graph`, GET `/api/route` |
| COGNITO_USER_POOLS (`CognitoAuthorizer`) | GET, POST `/api/admin/users` / PUT, DELETE `/api/admin/users/{username}` / PUT `/api/graph/closures` / PUT, DELETE `/api/locations/{location_id}` / GET, POST `/api/pins` / DELETE `/api/pins/{room_code}/{schedule_slot}` / POST `/api/schedules` / PUT, DELETE `/api/schedules/{room_code}/{schedule_slot}` |

สรุป: 4 route สาธารณะเป็น GET อย่างเดียว ส่วน 13 route ที่เหลือต้องมี JWT จาก Cognito ก่อนถึง Lambda การตรวจว่าเป็น admin หรือ staff ทำต่อในโค้ดของแต่ละ Lambda จาก group ใน JWT

Stage `Prod` (`aws apigateway get-stage`): `throttlingRateLimit` 100, `throttlingBurstLimit` 200 ใช้กับทุก method (`*/*`), `cachingEnabled` false

### ผลเรียก API จริงโดยไม่แนบ token

เรียกเมื่อ 2026-12-02T19:58:40Z (3 ธ.ค. 2569 เวลา 02:58 น. เวลาไทย) ด้วย `curl` แบบ GET อย่างเดียว ไม่ส่ง header `Authorization` ปิด id ของ API เป็น `<api-id>`

| คำขอ | HTTP | Body ที่ได้ |
|---|---|---|
| GET `<api-id>/Prod/api/pins` | 401 | `{"message":"Unauthorized"}` |
| GET `<api-id>/Prod/api/admin/users` | 401 | `{"message":"Unauthorized"}` |
| GET `<api-id>/Prod/api/route` (ไม่ส่ง from และ to) | 400 | `{"error":"Missing required query parameters","message":"Both \"from\" and \"to\" query parameters are required"}` |
| GET `<api-id>/Prod/api/route?from=ZZZ999&to=ZZZ998` (รหัสที่ไม่มี) | 200 | `{"found":false,"reason":"UNKNOWN_LOCATION"}` |

สรุป: route ที่ต้องมี JWT ถูก CognitoAuthorizer ปฏิเสธก่อนถึง Lambda ส่วน route สาธารณะตรวจพารามิเตอร์และตอบรหัสที่ไม่มีโดยไม่ล้ม ผลนี้ยังไม่ครอบคลุม 403 ของบัญชีที่ล็อกอินแล้ว (#233)

## Lambda

คำสั่ง: `aws lambda list-functions`

- 14 ฟังก์ชัน runtime `nodejs24.x` แบบ Zip, timeout 3 วินาทีทุกตัว
- MemorySize 1,024 MB เฉพาะ 4 ฟังก์ชันอ่านสาธารณะ (GetLocations, GetSchedules, GetGraph, GetRoute) ตัวอื่น 128 MB
- execution role แยกกัน 14 role (นับ role ไม่ซ้ำได้ 14)

## Cognito

คำสั่ง: `aws cognito-idp list-groups`, `list-users-in-group` (นับจำนวนเท่านั้น ไม่บันทึกชื่อผู้ใช้)

| Group | จำนวนผู้ใช้ |
|---|---:|
| admin | 1 |
| staff | 3 |
| user | 2 |

`EstimatedNumberOfUsers` 6, password ขั้นต่ำ 8 ตัวอักษร, MFA ปิดอยู่ (เป็นข้อจำกัดที่รายงานต้องระบุ)

## DynamoDB

คำสั่ง: `aws dynamodb describe-table` และ `aws dynamodb scan --select COUNT`

| Table | Billing mode | Items |
|---|---|---:|
| SmartFacultyLocations | PAY_PER_REQUEST | 131 |
| SmartFacultySchedules | PAY_PER_REQUEST | 231 |
| SmartFacultyGraph | PAY_PER_REQUEST | 590 (288 จุด + 302 เส้น) |
| SmartFacultyPins | PAY_PER_REQUEST | 4 |

## การใช้งานเดือนพฤศจิกายน 2569 จาก CloudWatch

ช่วงเวลา 2026-11-01T00:00Z ถึง 2026-12-01T00:00Z (ตรงกับรอบเดือนของ Cost Explorer) API `torch-v2` stage `Prod`

| Metric | ค่า |
|---|---:|
| Count (คำขอทั้งหมด) | 3,729 |
| 4XXError | 0 |
| 5XXError | 2 |
| Latency p50 | 36.8 ms |
| Latency p95 | 606.4 ms |
| Latency p99 | 1,386.3 ms |

ถ้านับตามเวลาไทย (UTC+7) ได้ Count 3,814, 4XX 0, 5XX 2

ข้อสังเกต: 4XXError เป็น 0 ทั้งเดือน แปลว่าเดือนนี้ไม่มีคำขอที่ถูกปฏิเสธเลย จึงไม่มี 401/403 จาก Production ในช่วงนี้ ผล 401 ที่เรียกแยกเมื่อ 3 ธ.ค. อยู่ในหัวข้อ "ผลเรียก API จริงโดยไม่แนบ token" ส่วน 403 ของบัญชีที่ล็อกอินต้องทดสอบตาม #233

## ค่าใช้จ่ายจริงเดือนพฤศจิกายน 2569 จาก Cost Explorer

เจ้าของบัญชีรันใน CloudShell: `aws ce get-cost-and-usage --time-period Start=2026-11-01,End=2026-12-01 --granularity MONTHLY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE`

| Service | UnblendedCost (USD) |
|---|---:|
| Amazon API Gateway | 0 |
| AWS Lambda | 0 |
| Amazon DynamoDB | -0.0000000006 |
| Amazon Cognito | 0 |
| Amazon S3 | 0.001376399 |
| AWS Data Transfer | -0.0013767665 |
| AmazonCloudWatch | 0 |
| อื่น ๆ (CloudFormation, CloudShell, Glue, KMS, Step Functions, Events, Tax) | ประมาณ 0 |

ยอดสุทธิทั้งบัญชีประมาณ 0.00 USD เพราะอยู่ใน Free Tier ตัวเลขการใช้งานจาก Cost Explorer ที่ตรงกับ CloudWatch: `APS1-ApiGatewayRequest` 3,729 requests, `APS1-Lambda-GB-Second` 6,509.6, `APS1-CognitoEssentialsMAU` 4

เทียบกับค่าประมาณจาก AWS Pricing Calculator ที่ปริมาณเดือนเดียวกันและราคา Singapore ประมาณ 0.22 USD ต่อเดือน ใน `v7-evidence/aws-pricing-calculator-2026-12-03.md` (PR #242)

หมายเหตุ: บัญชีนี้มีบริการอื่นนอกโปรเจกต์ด้วย (Glue, Step Functions) ยอดจึงเป็นยอดทั้งบัญชี ไม่ใช่เฉพาะ `torch-v2`

## สิ่งที่หลักฐานนี้ยังไม่ครอบคลุม

- การทดสอบ 401/403 ด้วยบัญชีที่ login จริงบน Production (#233)
- การเขียนข้อมูลของ staff บน Production (#235)
- Before และ After ภายใต้ผู้ใช้พร้อมกันบน Production (ดูผล loopback ใน `load-test-results.md`)
