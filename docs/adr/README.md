# Architecture Decision Records

ADR 0002 ถึง 0005 บันทึกย้อนหลังเมื่อ 3 ธ.ค. 2569 จาก Issue, PR และเอกสารที่ลิงก์ในแต่ละไฟล์

| ADR | Decision | V7 report (section 3.2) |
| :--- | :--- | :---: |
| [0001](0001-separate-graph-table.md) | Dedicated DynamoDB table for the routing graph and closures | D2 |
| [0002](0002-dynamodb-on-demand-over-rds.md) | DynamoDB on-demand instead of RDS for V2 data | D1 |
| [0003](0003-server-side-route-calculation.md) | Calculate routes in Lambda, not in the browser | D3 |
| [0004](0004-in-code-multi-tier-caching.md) | Multi-tier caching in code instead of an API Gateway cache cluster | D4 |
| [0005](0005-remove-lambda-reserved-concurrency.md) | Remove Lambda reserved concurrency to keep the pipeline role narrow | D5 |
