# ประมาณการค่าใช้จ่าย AWS V7 / Singapore

Issue [#232](https://github.com/PhurinKaewpuangsek/perimeter/issues/232) / คำนวณวันที่ 3 ธันวาคม 2569 ด้วย [AWS Pricing Calculator](https://calculator.aws/) สำหรับ `ap-southeast-1`

| บริการ | ค่าที่ป้อนต่อเดือน | ค่าโดยประมาณ (USD) |
|---|---|---:|
| [Amazon API Gateway](calculator-apigateway.png) | REST API 3,729 คำขอ (0.003729 ล้าน) ไม่มี cache cluster | 0.02 |
| [AWS Lambda](calculator-lambda.png) | x86, 17,561 คำขอ, 1,024 MB, 371 ms ต่อคำขอ, ephemeral storage 512 MB, ปิด Free Tier ในตัวคำนวณ | 0.11 |
| [Amazon DynamoDB](calculator-dynamodb.png) | Standard on-demand, 17,993 read units, 15 write units, พื้นที่สมมติ 0.001 GB | 0.00 |
| [Amazon S3](calculator-s3.png) | Standard, ประมาณพื้นที่ 0.2636917537 GB, Tier 1 14,576 คำขอ, Tier 2 17,819 คำขอ | 0.09 |
| [Amazon Cognito](calculator-cognito.png) | Essentials / ผู้ใช้งานภายในโดยตรง 4 MAU | 0.00 |
| **รวมยอดที่ Calculator แสดงต่อบริการ** | **USD ต่อเดือน** | **0.22** |

## ที่มาของค่าที่ป้อน

- ใช้ Cost Explorer ที่ทีมส่งให้ โดยเลือกช่วง 1 พ.ย. ถึงก่อน 1 ธ.ค. 2569 และอ่าน usage type ที่ขึ้นต้นด้วย `APS1` สำหรับ Singapore การรวมตาม usage type แสดงระดับบัญชี จึงอาจรวมทรัพยากรอื่นที่ใช้บริการเดียวกัน
- API Gateway, Cognito และ DynamoDB ใช้จำนวนจาก usage type ที่ระบุประเภทได้ชัดเจน DynamoDB ใช้รายการขนาด 1 KB และเลือก read แบบ strongly consistent เพื่อให้ 1 คำขอแทน 1 read unit ในตัวคำนวณ พื้นที่ 0.001 GB เป็นสมมติฐานจากประมาณการเดิมของทีม พื้นที่จริงไม่ได้แยกตามตารางในข้อมูลที่แนบ
- Lambda ใช้ `APS1-Lambda-GB-Second` 6,509.613125 GB-s เป็นฐาน ตัวเลข `APS1-Request` 17,561 เป็นตัวแทนจำนวน invocations เพราะรายงานไม่แจกแจงตามบริการในมิตินี้ ใช้ 1,024 MB เป็นหน่วยเทียบเท่าและปัดเวลาเฉลี่ยจาก `6509.613125 / 17561 * 1000` เป็น 371 ms เพื่อป้อนค่าจำนวนเต็ม ผลจึงใกล้กับปริมาณ GB-s ที่สังเกตได้
- S3 ใช้ usage type `APS1-TimedStorage-ByteHrs`, `APS1-Requests-Tier1` และ `APS1-Requests-Tier2` เป็นค่าประมาณระดับบัญชี รวมการใช้งานนอกโครงการได้ ผลนี้ครอบคลุมพื้นที่และคำขอ S3 Standard ไม่แจกแจง egress เพราะข้อมูล Data Transfer ที่แนบไม่ได้แยกตามบริการ
- แบบจำลองครอบคลุม 5 บริการหลักตามตาราง ยอดรวมใช้ค่าที่หน้าสรุปแสดงถึงสองตำแหน่ง ยังไม่รวม CloudWatch Logs, Data Transfer, ภาษี และส่วนลดตามบัญชี ผลประมาณการใช้เงื่อนไข Free Tier ตามที่แต่ละหน้าตั้งไว้ โดยปิด Free Tier สำหรับ Lambda โดยเฉพาะ

## เทียบกับประมาณการเดิม

[ประมาณการเดิม](../aws-cost-estimate.md) อยู่ที่ 0.02 ถึง 0.27 USD ต่อเดือน โดยใช้สมมติฐาน 1,000 และ 20,000 ครั้งต่อเดือนกับราคาใน `us-east-1` ประมาณการ V7 ใช้ปริมาณเดือนพฤศจิกายนและราคา Singapore ตัวเลขต่างกันตามภูมิภาค รายการที่รวม และวิธีตั้งราคา
