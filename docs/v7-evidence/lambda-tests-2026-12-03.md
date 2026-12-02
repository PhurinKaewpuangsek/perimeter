# ผลทดสอบ Lambda ในเครื่อง / 3 ธันวาคม 2569

Issue [#234](https://github.com/PhurinKaewpuangsek/perimeter/issues/234) / โค้ดที่ทดสอบ `d3e4096` / Windows / Node.js 24.16.0 / npm 11.13.0

รัน `npm ci --no-audit --no-fund` ในแต่ละไดเรกทอรี `functions/<name>` จากนั้นรัน `node --test --test-reporter=tap index.test.mjs` ในไดเรกทอรีเดียวกัน สำหรับ `get-route` รันเพิ่ม `node --test --test-reporter=tap route.test.mjs`

| ฟังก์ชัน | ชุดทดสอบ | ทดสอบ | ผ่าน | ไม่ผ่าน |
|---|---|---:|---:|---:|
| create-pin | index.test.mjs | 5 | 5 | 0 |
| create-schedule | index.test.mjs | 19 | 19 | 0 |
| delete-location | index.test.mjs | 7 | 7 | 0 |
| delete-pin | index.test.mjs | 4 | 4 | 0 |
| delete-schedule | index.test.mjs | 7 | 7 | 0 |
| get-graph | index.test.mjs | 7 | 7 | 0 |
| get-locations | index.test.mjs | 7 | 7 | 0 |
| get-pins | index.test.mjs | 4 | 4 | 0 |
| get-route | index.test.mjs | 8 | 8 | 0 |
| get-route | route.test.mjs | 19 | 19 | 0 |
| get-schedules | index.test.mjs | 9 | 9 | 0 |
| manage-users | index.test.mjs | 22 | 22 | 0 |
| update-closure | index.test.mjs | 31 | 31 | 0 |
| update-location | index.test.mjs | 7 | 7 | 0 |
| update-schedule | index.test.mjs | 40 | 40 | 0 |
| **รวม 14 ฟังก์ชัน** | **15 ชุด** | **196** | **196** | **0** |

ทั้ง 15 คำสั่งออกด้วยรหัส 0 และไม่มี test ที่ skipped, cancelled หรือ todo ผลนี้ยืนยันพฤติกรรมที่ชุดทดสอบในเครื่องครอบคลุม ส่วนสถานะ JWT และการอนุญาตบนระบบจริงติดตามใน [#233](https://github.com/PhurinKaewpuangsek/perimeter/issues/233) และ [#235](https://github.com/PhurinKaewpuangsek/perimeter/issues/235)
