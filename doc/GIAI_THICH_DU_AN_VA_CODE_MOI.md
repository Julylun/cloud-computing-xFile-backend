# 📖 TỔNG QUAN DỰ ÁN & TÀI LIỆU HƯỚNG DẪN DÀNH CHO THÀNH VIÊN NHÓM

> **Tài liệu bàn giao kỹ thuật**: Giúp bạn và đồng đội hiểu toàn diện kiến trúc hiện tại, các module và API đã được xây dựng, cách thức hoạt động của từng tính năng, và các bước cần triển khai tiếp theo theo đúng lộ trình (Roadmap).

---

## 1. 🌟 Bức Tranh Tổng Thể Của Dự Án

* **Tên dự án:** Sheets (xFile Backend — Dịch vụ lưu trữ và chia sẻ file qua link tương tự WeTransfer/Google Drive).
* **Công nghệ cốt lõi:**
  * **Framework:** NestJS (Node.js + TypeScript, ESM `type: module`).
  * **Cơ sở dữ liệu:** PostgreSQL (kết nối và quản lý qua **Prisma ORM 7** với `@prisma/adapter-pg`).
  * **Tài liệu API:** Swagger UI (`http://localhost:3000/api/docs`).
  * **Kiểm thử tự động:** Vitest (`16/16 tests passed`).

### 💡 Quy tắc kiến trúc bất di bất dịch (Architecture Principles):
1. **Database KHÔNG lưu blob file trực tiếp:** Database chỉ lưu metadata của file (*tên gốc, dung lượng byte, MIME type, `storage_key`*).
2. **Cấu trúc lưu file vật lý trên đĩa:** File được lưu tại thư mục `uploads/` theo định dạng chuẩn:
   ```text
   uploads/<ownerId|guest>/<uuid>/<tên-file-đã-sanitize>
   ```
3. **Chống tràn RAM khi upload file lớn (500MB):** Dùng `Multer.diskStorage` ghi file dạng stream chunk trực tiếp xuống ổ cứng, tuyệt đối không nạp toàn bộ file 500MB vào bộ nhớ RAM.
4. **Quyền truy cập do Link quyết định:** Sau khi upload file, chủ sở hữu tạo Link và cấu hình chế độ truy cập:
   * **Public:** Bất kỳ ai có link đều mở và tải file được.
   * **Private:** Chỉ chủ sở hữu file mới có quyền truy cập.
   * **Password:** Phải nhập đúng mật khẩu của link mới tải được.
   * **Team & Email Allowlist (Cộng dồn — OR):** Người dùng đã đăng nhập thuộc Team được chia sẻ hoặc có email nằm trong danh sách cấp phép đều mở được.

---

## 2. 🏗️ Các Luồng Hoạt Động Cốt Lõi Đã Xây Dựng

```
                       1. LUỒNG XÁC THỰC & PROFILE
                       
 [ Client ]
    │
    ├─ (1) POST /auth/register ─────> Tạo user (status = pending) + Gửi OTP qua email (hoặc console)
    ├─ (2) POST /auth/verify-otp ───> Nhập OTP ➔ Kích hoạt user (status = active)
    ├─ (3) POST /auth/login ────────> Kiểm tra pass (bcrypt) ➔ Cấp JWT Access Token + lưu hash vào auth_tokens
    ├─ (4) GET  /users/me ──────────> Lấy chi tiết Profile (email, username, display_name, storage_used_bytes)
    ├─ (5) PATCH /users/me ─────────> Đổi tên hiển thị (display_name - Mã A3)
    └─ (6) PATCH /users/me/password > Đổi mật khẩu (Mã A4) ➔ Thu hồi toàn bộ JWT cũ trong auth_tokens

─────────────────────────────────────────────────────────────────────────────────

                     2. LUỒNG TẠO VÀ QUẢN LÝ LINK
                     
 [ Client (Đã đăng nhập) ]
    │
    ├─ (1) POST /links (multipart) ─> Upload file (tối đa 500MB)
    │                                 Ghi stream xuống uploads/temp/<uuid>
    │                                 Kiểm tra size <= 500MB (nếu vượt ➔ 413 Payload Too Large)
    │                                 Di chuyển sang uploads/<userId>/<uuid>/<tên-file>
    │                                 DB Transaction: Tạo File, tăng users.storage_used_bytes, tạo Link
    │                                 Rollback: Nếu DB lỗi ➔ Tự động xóa sạch file trên đĩa
    │
    ├─ (2) GET /links ──────────────> Lấy danh sách link do tôi tạo ra
    ├─ (3) GET /links/:idOrSlug ────> Xem chi tiết 1 link (hỗ trợ cả ID số hoặc Slug chuỗi)
    └─ (4) DELETE /links/:idOrSlug ─> Xóa hẳn link khỏi DB (Hard Delete)
                                      Nếu không còn link nào dùng file ➔ Xóa bản ghi files,
                                      hoàn lại storage_used_bytes và xóa file vật lý trên đĩa.
```

---

## 3. 🔍 Chi Tiết Các Module Trong Mã Nguồn

### 📁 A. `StorageModule` ([src/storage/](file:///d:/Cloud/src/storage))
* Đóng gói dưới dạng `@Global()` để dùng chung cho toàn bộ dự án.
* **`StorageService`** cung cấp các phương thức:
  * `moveTempToStorage(tempPath, ownerId, originalName)`: Tạo UUID, sanitize tên file an toàn, chuyển file sang thư mục chính thức và trả về `storageKey`.
  * `resolveAbsolutePath(storageKey)`: Kiểm tra an toàn, ngăn chặn triệt để tấn công **Path Traversal** (`../`).
  * `deleteFile(storageKey)`: Xóa file vật lý trên ổ đĩa và dọn dẹp thư mục cha nếu rỗng.
  * `deleteTempFile(tempPath)`: Xóa file tạm thời khi upload bị lỗi.

### 📁 B. `LinksModule` ([src/links/](file:///d:/Cloud/src/links))
* **Mã nghiệp vụ:** `B1` (Tạo link 500MB) và `C2` (Xóa link).
* **`POST /links`**:
  * Nhận `file` qua `FileInterceptor('file', multerOptions)`.
  * Nhận DTO: `title?`, `access_mode?` (`public` | `private` | `password`), `custom_slug?`, `password?`.
  * Tự động sinh `slug` 8 ký tự ngẫu nhiên (hoặc dùng custom slug nếu người dùng truyền lên).
* **`GET /links` & `GET /links/:idOrSlug`**:
  * Tra cứu link kèm metadata file (`original_name`, `size_bytes`, `mime_type`).
* **`DELETE /links/:idOrSlug`**:
  * Kiểm tra quyền sở hữu (`file.owner_id === userId`).
  * Xóa hẳn (Hard delete) link khỏi database.
  * Dọn dẹp cascade thông minh: Nếu file không còn liên kết nào khác trỏ tới, tự động xóa file trong DB, trừ dung lượng tài khoản và xóa file trên ổ cứng.

### 📁 C. `UsersModule` ([src/users/](file:///d:/Cloud/src/users))
* **Mã nghiệp vụ:** `A3` (Đổi tên) và `A4` (Đổi mật khẩu).
* **`GET /users/me` (hoặc `/users/profile`)**:
  * Trả về profile người dùng hiện tại, định dạng `storage_used_bytes` an toàn cho JSON.
* **`PATCH /users/me`**:
  * Đổi tên hiển thị (`display_name`) với validation từ 2 đến 50 ký tự.
* **`PATCH /users/me/password` (hoặc `POST /users/change-password`)**:
  * Kiểm tra mật khẩu cũ bằng `bcrypt.compare`.
  * Chặn mật khẩu mới trùng mật khẩu cũ; so khớp `confirm_password`.
  * Băm mật khẩu mới bằng `bcrypt.hash`.
  * **Thu hồi phiên đăng nhập:** Transaction cập nhật mật khẩu đồng thời gắn cờ `revoked_at = now()` cho toàn bộ token cũ trong bảng `auth_tokens`.

### 📁 D. `AuthModule` ([src/auth/](file:///d:/Cloud/src/auth))
* **Mã nghiệp vụ:** `A1` (Đăng ký, kích hoạt OTP) và Đăng nhập JWT.
* **`POST /auth/register`**: Tạo user trạng thái `pending`, sinh OTP 6 số, gửi email qua Nodemailer (có fallback in ra terminal `[DEV OTP]`).
* **`POST /auth/verify-otp`**: Kích hoạt tài khoản sang `active`.
* **`POST /auth/login`**: Xác thực mật khẩu, kiểm tra trạng thái kích hoạt, cấp JWT token (1 giờ) và lưu hash token vào bảng `auth_tokens`.
* **`JwtAuthGuard`**: Guard kiểm tra Bearer token trong Header và đối chiếu bảng `auth_tokens` trong database.

---

## 4. 🗺️ Bảng Đối Chiếu Roadmap 12 Tuần

Căn cứ theo **Chương 10 — Lộ trình 12 tuần chi tiết** trong tài liệu đồ án:

| Tuần | Chủ đề | Công việc chính | Trạng thái |
| :---: | :--- | :--- | :---: |
| **Tuần 1** | Nền tảng | Cài đặt môi trường, Git, NestJS, Docker, Prisma | ✅ **Xong 100%** |
| **Tuần 2** | REST & NestJS | HealthModule (`/health`), Todos CRUD mẫu, Swagger UI (`/api/docs`) | ✅ **Xong 100%** |
| **Tuần 3** | PostgreSQL & Prisma | Chạy Postgres Docker, thiết kế schema, chạy 2 migration tạo đủ các bảng | ✅ **Xong 100%** |
| **Tuần 4** | Xác thực & Người dùng | Đăng ký, kích hoạt OTP, Đăng nhập JWT, Profile, Đổi tên (A3), Đổi mật khẩu (A4) | ✅ **Xong 95%** |
| **Tuần 5** | Upload & Quản lý Link | StorageModule, POST /links (500MB - B1), Xóa link (C2), dọn dẹp file đĩa | ✅ **Xong phần cốt lõi** |
| **Tuần 6** | Truy cập Link & Guest | Public module (Info, Unlock, Download Stream), Guest upload 200MB 1 ngày | ⏳ **BƯỚC TIẾP THEO** |
| **Tuần 7-12**| Hạ tầng & Nâng cao | Docker Compose production, VPS, Nginx HTTPS, CI/CD, Module Team (D1-D6), Báo cáo | ⏳ *Giai đoạn sau* |

---

## 5. 🎯 Hướng Dẫn Cho Thành Viên Làm Tiếp: CẦN LÀM GÌ TIẾP THEO?

Dưới đây là danh sách các tính năng được khuyến nghị cho bạn hoặc đối tác phát triển tiếp theo để hoàn tất trọn vẹn **Giai đoạn MVP (Phase 1)**:

### 🚀 Ưu tiên 1: Xây dựng Module `Public` — Truy cập & Tải file (Tuần 6 — P1 Cao)
Đây là mảnh ghép còn lại để luồng chia sẻ file hoạt động khép kín (Người gửi tạo link ➔ Người nhận mở và tải file):

1. **`GET /public/links/:slug` (Xem thông tin link công khai):**
   * Không bắt buộc đăng nhập (nếu link là public).
   * Kiểm tra link có bị khóa/hết hạn hay không (`assertCanAccess`).
   * Trả về thông tin cơ bản: Tiêu đề, tên file, dung lượng, thời gian tạo, chế độ truy cập (`public`, `password`, `private`).
2. **`POST /public/links/:slug/unlock` (Mở khóa link có mật khẩu):**
   * Nếu `access_mode = 'password'`: Người dùng nhập mật khẩu ➔ Kiểm tra bcrypt ➔ Trả về một `link_token` tạm thời để được phép tải file.
3. **`GET /public/links/:slug/download` (Tải file bằng Stream):**
   * Kiểm tra quyền truy cập link.
   * Dùng `StreamableFile` kết hợp `fs.createReadStream(storagePath)` để stream file về client (tránh tốn RAM server).
   * Thiết lập Header:
     ```http
     Content-Type: application/octet-stream
     Content-Disposition: attachment; filename*=UTF-8''<tên-file-gốc>
     X-Content-Type-Options: nosniff
     ```
   * Tăng `download_count` trong bảng `links`.

---

### 🚀 Ưu tiên 2: Tính năng B2 — Tạo link cho Khách vãng lai (Guest) (P1 Cao)
* Cho phép người dùng chưa đăng nhập có thể upload file và tạo link chia sẻ nhanh:
  * Giới hạn dung lượng tối đa: **200MB**.
  * Tự động đặt thời hạn hết hạn: **1 ngày** (`expires_at = now() + 24 * 60 * 60 * 1000`).
  * Cột `owner_id` trong bảng `files` để giá trị `NULL`.
  * Thư mục lưu trữ: `uploads/guest/<uuid>/<tên-file>`.

---

### 🚀 Ưu tiên 3: Tính năng C1 — Chỉnh sửa bảo mật link (P1 Cao)
* Endpoint: `PATCH /links/:idOrSlug/security`
* Cho phép chủ link thay đổi qua lại giữa các chế độ: `public`, `private`, hoặc cập nhật `password` cho link.

---

### 🚀 Ưu tiên 4: Tính năng A2 — Quên tài khoản / Đặt lại mật khẩu (P1 Cao)
* Sử dụng bảng `password_reset_tokens` đã có sẵn trong schema:
  1. `POST /auth/forgot-password`: Nhập email ➔ Sinh token ngẫu nhiên có hạn 15 phút ➔ Gửi link reset về email.
  2. `POST /auth/reset-password`: Nhận token và mật khẩu mới ➔ Cập nhật `password_hash` và đánh dấu token đã dùng.

---

## 6. 🧪 Kiểm Tra Dự Án Trước Khi Tiếp Tục

Mỗi khi kéo code về hoặc trước khi viết tính năng mới, hãy chạy:

```bash
# 1. Chạy toàn bộ 16 ca test tự động
npm run test

# 2. Kiểm tra biên dịch TypeScript
npm run build

# 3. Chạy server phát triển
npm run start:dev

# 4. Mở Swagger UI để test trực tiếp
# http://localhost:3000/api/docs
```
