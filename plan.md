# Plan hoan thanh bai tap Import User + Gui email Mailtrap

Tai lieu nay huong dan tung buoc de hoan thanh bai tap giang vien giao:

- Import user tu file co 2 cot: `username,email`
- Tu dong tao `password` random 16 ky tu
- Gan role mac dinh `user`
- Gui email thong bao password cho user qua Mailtrap
- Co huong dan test, chup hinh Mailtrap va day code len git

## 1) Chuan bi moi truong

1. Chay MongoDB va app:
   - `docker compose up -d`
   - `npm install`
   - `npm start`
2. Tao tai khoan Mailtrap va tao Inbox.
3. Lay thong so SMTP trong Mailtrap.

## 2) Cau hinh bien moi truong Mailtrap

Can tao bien moi truong truoc khi chay app:

- `MAILTRAP_HOST`
- `MAILTRAP_PORT`
- `MAILTRAP_USER`
- `MAILTRAP_PASS`
- `MAIL_FROM` (khuyen nghi, co the bo qua)

Vi du (PowerShell):

```powershell
$env:MAILTRAP_HOST="sandbox.smtp.mailtrap.io"
$env:MAILTRAP_PORT="2525"
$env:MAILTRAP_USER="your_mailtrap_user"
$env:MAILTRAP_PASS="your_mailtrap_pass"
$env:MAIL_FROM="noreply@nnptud-c6.local"
npm start
```

**Quan trong (PowerShell):** Khong giong bash/Linux, ban **khong duoc** go lenh kieu `MAILTRAP_HOST=...` tren mot dong rieng (se bao loi `is not recognized`). Chi dung mot trong hai cach:

1. **Khuyen nghi:** Sua file `.env` bang Notepad (xem `.env.example`), roi chi can `npm start` — dotenv se doc file.
2. **Tam thoi trong session:** Moi bien phai co tien to `$env:`:
   - `$env:MAILTRAP_HOST="sandbox.smtp.mailtrap.io"`

**Ghi file `.env` bang PowerShell (here-string):**

```powershell
cd D:\Tung_NNPTUDM\NNPTUD-C6
@"
MAILTRAP_HOST=sandbox.smtp.mailtrap.io
MAILTRAP_PORT=2525
MAILTRAP_USER=PASTE_SMTP_USERNAME
MAILTRAP_PASS=PASTE_SMTP_PASSWORD
MAIL_FROM=noreply@nnptud-c6.local
MAIL_SEND_DELAY_MS=3500
"@ | Set-Content -Path .env -Encoding utf8
```

## 2b) Loi Docker: `dockerDesktopLinuxEngine` / `cannot find the file specified`

Loi nay nghia la **Docker Desktop chua chay** (hoac chua cai). Cach xu ly:

1. Mo **Docker Desktop** tren Windows, doi den khi trang thai **Running**.
2. Chay lai: `docker compose up -d`
3. Neu khong dung Docker: cai MongoDB local hoac dung MongoDB Atlas, va sua chuoi ket noi trong `app.js` (ngoai pham vi bai tap mac dinh).

## 3) Chuan bi file import user

Tao file `users.csv` voi noi dung:

```csv
username,email
user01,user01@example.com
user02,user02@example.com
```

Luu y:

- Header bat buoc la `username,email`
- Moi dong phai co du 2 gia tri

## 4) API import da duoc bo sung

- Endpoint: `POST /api/v1/users/import`
- Content-Type: `multipart/form-data`
- Field file: `file` (upload file CSV)

Ket qua tra ve gom:

- `total`: tong so dong doc tu file
- `created`: so user tao moi
- `skipped`: so user bo qua (trung username/email)
- `mailed`: so email gui thanh cong
- `items`: chi tiet tung dong

## 5) Test bang Postman (bat buoc)

1. Tao request:
   - Method: `POST`
   - URL: `http://localhost:3000/api/v1/users/import`
2. Chon tab Body -> `form-data`.
3. Tao key:
   - Key: `file`
   - Type: `File`
   - Value: chon file `users.csv`
4. Bam `Send`.
5. Kiem tra response:
   - `created > 0`
   - `mailed = created` (neu Mailtrap cau hinh dung)

## 6) Kiem tra email trong Mailtrap

1. Mo Inbox Mailtrap.
2. Kiem tra email da gui toi tung user.
3. Chup man hinh:
   - Danh sach email trong inbox
   - Noi dung email co `username` + `password` random 16 ky tu

## 7) Kiem tra du lieu MongoDB

1. Mo MongoDB Compass.
2. Vao DB `NNPTUD-C6`, collection `users`.
3. Xac nhan:
   - User moi da duoc tao
   - Role da gan vao role `user`
   - Password duoc hash (khong luu plain text)

## 8) Hoan thien nop bai (git + minh chung)

1. Them thay doi:
   - `git add .`
2. Commit:
   - `git commit -m "update product"`
   - hoac message mo ta ro hon, vi du:
     `git commit -m "add user csv import with random password and mailtrap email"`
3. Push:
   - `git push origin main`
4. Nop bao cao kem hinh anh:
   - Anh Postman goi API import thanh cong
   - Anh Mailtrap inbox + noi dung email
   - Anh du lieu users trong Compass

## 9) Kich ban loi can test them

- File khong dung header (`username,email`) -> API bao loi
- Dong thieu username/email -> API bao loi
- Trung username/email -> item bi `skipped`
- Thieu bien moi truong Mailtrap -> API bao loi cau hinh

