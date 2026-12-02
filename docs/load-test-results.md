# ผล Load Test เส้นทางหน้าแผนที่ / 3 ธันวาคม 2569

เกี่ยวข้องกับ [#150](https://github.com/PhurinKaewpuangsek/perimeter/issues/150) และรายงาน V7 หัวข้อ 5.8 ทดสอบโค้ด `d3e4096` เวลา 01:01–01:04 น. (UTC+7)

## สภาพแวดล้อม

- Node.js 24.16.0 บน Windows 11 และ Locust 2.48.0 บน Python 3.11.15
- Node HTTP adapter บน loopback เรียก handler จริงของ Lambda ทั้ง 4 เส้นทาง เก็บ seed ใน DynamoDB Local แบบ in-memory ใน Docker
- ใช้ seed จาก repo จำนวน 131 สถานที่, 219 กำหนดการ และ 590 รายการกราฟ ทดสอบก่อนวัดว่าทั้ง 4 เส้นทางตอบ 200 และเส้นทางข้ามชั้นมีอยู่จริง
- ผู้ใช้จำลองแต่ละรายอ่าน locations, schedules, graph และขอเส้นทางจาก `LC3-F1-R103` ไป `LC3-F2-R227` แล้วรอสุ่ม 0.8–1.6 วินาทีก่อนวนครั้งถัดไป
- แยกการรันตามระดับ 10, 50, 100 และ 200 users ระยะ 40 วินาทีต่อระดับ รวม ramp-up ที่กำหนดไว้ 50 users/s วัดด้วยค่า cache ตาม handler ปัจจุบัน

## ผลทดสอบ

| ผู้ใช้จำลอง | คำขอ | คำขอ/s | p50 (ms) | p95 (ms) | ข้อผิดพลาด | ผลดิบ |
|---:|---:|---:|---:|---:|---:|---|
| 10 | 1,308 | 33.03 | 1 | 2 | 0 (0%) | [CSV](v7-evidence/locust-local-10-users.csv) |
| 50 | 6,648 | 167.49 | 1 | 2 | 0 (0%) | [CSV](v7-evidence/locust-local-50-users.csv) |
| 100 | 13,119 | 330.05 | 1 | 3 | 0 (0%) | [CSV](v7-evidence/locust-local-100-users.csv) |
| 200 | 25,648 | 646.20 | 1 | 4 | 0 (0%) | [CSV](v7-evidence/locust-local-200-users.csv) |

Locust นับคำขอ route ที่ตอบ 200 แต่หาเส้นทางไม่พบเป็น failure ด้วย รอบที่ 200 users มี p95 รายเส้นทาง 3–4 ms และไม่มีข้อผิดพลาด ค่าสูงสุดรวม 71 ms ตามไฟล์ CSV

## ข้อจำกัด

ตัวเลขเป็นการวัด loopback ผ่านโค้ดปัจจุบันและ DynamoDB Local จึงยังไม่ยืนยันจำนวนผู้ใช้ที่ Production รองรับ ประกอบการตีความคู่กับหลักฐานวัดบน Production แบบส่งทีละคำขอใน #237 การทดสอบนี้ยังไม่ครอบคลุม API Gateway throttling, Lambda cold starts, เครือข่ายจริง, การล็อกอิน, การเขียน และ Before–After แบบผู้ใช้พร้อมกัน

## ทำซ้ำ

รันจาก root ของ repo ใน PowerShell โดยใช้ Docker และ uv

```powershell
foreach ($name in 'get-locations','get-schedules','get-graph','get-route') {
  npm --prefix "functions/$name" ci --no-audit --no-fund
}
docker run --rm --detach --name perimeter-v7-ddb-loadtest --publish 127.0.0.1:18080:8000 amazon/dynamodb-local@sha256:6ada631ec7aa5fc83446855eb17233e3dad184fec47477e8140c6c569cfe0c86 -jar DynamoDBLocal.jar -inMemory -sharedDb
node loadtest/local-read-api.mjs
```

เมื่อขึ้น Ready ให้เปิดอีก shell แล้วรัน

```powershell
$results = Join-Path ([IO.Path]::GetTempPath()) 'perimeter-v7-locust-results'
New-Item -ItemType Directory -Path $results -Force | Out-Null
foreach ($users in 10,50,100,200) {
  $prefix = Join-Path $results "users-$users"
  uv tool run --python 3.11 --from 'locust==2.48.0' locust -f loadtest/locust-local-read.py --headless -u $users -r 50 -t 40s --only-summary --csv $prefix
}
```

เมื่อเสร็จให้หยุด Node ด้วย Ctrl+C และรัน `docker stop perimeter-v7-ddb-loadtest` เพื่อเก็บ container ชั่วคราว
