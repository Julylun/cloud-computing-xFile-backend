# 📖 TỔNG QUAN DỰ ÁN & TÀI LIỆU HƯỚNG DẪN DÀNH CHO THÀNH VIÊN NHÓM

> **Tài liệu bàn giao kỹ thuật**: Giúp bạn và đồng đội hiểu toàn diện kiến trúc hiện tại, các module và API đã được xây dựng, cách thức hoạt động của từng tính năng, và các bước cần triển khai tiếp theo theo đúng lộ trình (Roadmap).

---

## 1. 🌟 Bức Tranh Tổng Thể Của Dự Án

* **Tên dự án:** Sheets (xFile Backend — Dịch vụ lưu trữ và chia sẻ file qua link tương tự WeTransfer/Google Drive).
* **Công nghệ cốt lõi:**
  * **Framework:** NestJS (Node.js + TypeScript, ESM `type: module`).
  * **Cơ sở dữ liệu:** PostgreSQL (kết nối và quản lý qua **Prisma ORM 7** với `@prisma/adapter-pg`).
  * **Tài liệu API:** Swagger UI (`http://localhost:3000/api/docs`).
  * **Kiểm thử tự động:** Vitest (`23/23 tests passed`).

### 💡 Quy tắc kiến trúc cốt lõi:
1. **User đã đăng nhập — Mô hình 1 File (Folder) — N Links:**
   * **Bước 1: Upload file / folder trước** qua `FilesModule` (`POST /files`). Server nén folder thành `.zip` và lưu metadata vào bảng `files`, trả về `file_id`.
   * **Bước 2: Tạo link chia sẻ từ `file_id` đã có** qua `LinksModule` (`POST /links`).
   * **Format Link chuẩn:** `<userId>/files/<custom-link>` (Ví dụ: `1/files/nhom-a`, `1/files/nhom-b`, `1/files/k7X9pQw2`).
   * Xóa 1 link không làm mất file vật lý trên đĩa.
2. **Khách vãng lai (Guest) — Upload nhanh 1 bước:**
   * **Không cần đăng nhập:** Upload file tối đa **50MB** qua `POST /guess/files` hoặc `POST /links/guest`.
   * **Nhận link copy ngay lập tức:** Trả về link dạng `guess/files/<uuid>`.
   * **Thời hạn 24 giờ:** Tự động hết hạn và xóa sạch file vật lý + dữ liệu sau 24h.
   * `owner_id = NULL` trong database, không tính quota dung lượng người dùng.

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
    ├─ (5) PATCH /users/me ─────────> Đổi tên hiển thị (display_name)
    └─ (6) PATCH /users/me/password > Đổi mật khẩu ➔ Thu hồi toàn bộ JWT cũ trong auth_tokens

─────────────────────────────────────────────────────────────────────────────────

                 2. LUỒNG QUẢN LÝ FILE & TẠO LINK (USER ĐÃ ĐĂNG NHẬP)
                     
 [ Client (Đã đăng nhập) ]
    │
    ├─ (1) POST /files (multipart) ─> BƯỚC 1: Upload file thường hoặc nguyên folder (tự nén ZIP)
    │                                 Ghi stream tạm ➔ Lưu vào uploads/<userId>/<uuid>/<tên-file>
    │                                 Tạo bản ghi trong bảng files ➔ Trả về file_id
    │
    ├─ (2) GET  /files ─────────────> Danh sách toàn bộ file của tôi (kèm danh sách links của từng file)
    ├─ (3) GET  /files/:id ─────────> Chi tiết file và tất cả các link liên kết
    ├─ (4) DELETE /files/:id ───────> Xóa hẳn file: Xóa bản ghi files, xóa file đĩa, hoàn dung lượng
    │
    ├─ (5) POST /links (JSON) ──────> BƯỚC 2: Tạo link từ file_id đã upload
    │                                 Format slug: <userId>/files/<custom-slug>
    │                                 - Share Nhóm A (tải không giới hạn)
    │                                 - Share Nhóm B (tải tối đa K lần)
    │                                 - Share Cá nhân / Hạn chót ngày X
    │
    ├─ (6) GET /links ──────────────> Danh sách tất cả link của tôi
    ├─ (7) GET /links/:id ──────────> Xem chi tiết cài đặt của 1 link
    └─ (8) DELETE /links/:id ───────> Xóa link chia sẻ (Giữ nguyên file gốc)

─────────────────────────────────────────────────────────────────────────────────

                 3. LUỒNG KHÁCH VÃNG LAI (GUEST - TỐI ĐA 50MB, HẠN 24H)
                     
 [ Khách chưa đăng nhập ]
    │
    └─ (1) POST /guess/files (multipart) ──> Upload file (tối đa 50MB)
           (hoặc POST /links/guest)          Lưu vào uploads/guest/<uuid>/<tên-file>
                                             Tạo file (owner_id = NULL) + Tạo link (expires_at = now + 24h)
                                             Trả về ngay link để copy: /guess/files/<uuid>

─────────────────────────────────────────────────────────────────────────────────

                 4. LUỒNG TRUY CẬP VÀ TẢI FILE THEO LINK
                     
 [ Người nhận (Công khai / Nhóm / Cá nhân / Khách) ]
    │
    ├─ (1) GET /links/:userId/files/:slug ──────────> Xem thông tin file, kiểm tra còn hạn / lượt tải
    │  (hoặc GET /guess/files/:uuid)
    │
    └─ (2) GET /links/:userId/files/:slug/download ─> Kiểm tra phân quyền (Nhóm, Email, Mật khẩu, Thời hạn, K lượt)
       (hoặc GET /guess/files/:uuid/download)        Nếu quá 24h đối với khách ➔ Tự xóa file và báo lỗi 403
                                                     Stream file tải về (`Content-Disposition: attachment`)
                                                     Tăng download_count và access_count
```

---

## 3. 🔍 Chi Tiết Các Module Trong Mã Nguồn

### 📁 A. `GuestController` ([src/links/guest.controller.ts](file:///d:/Cloud/src/links/guest.controller.ts))
* **`POST /guess/files`** (hoặc `POST /links/guest`): Upload file khách tối đa 50MB. Trả về ngay `share_path: "/guess/files/<uuid>"` để copy.
* **`GET /guess/files/:uuid`**: Xem thông tin link khách.
* **`GET /guess/files/:uuid/download`**: Stream file tải về. Tự động kiểm tra thời hạn 24 giờ.

### 📁 B. `FilesModule` ([src/files/](file:///d:/Cloud/src/files))
* **`POST /files`**: Nhận 1 file đơn lẻ hoặc nhiều file folder (tự nén ZIP). Trả về `file_id`.
* **`GET /files`**: Liệt kê các file của tài khoản cùng các links đã tạo từ file đó (thể hiện mô hình 1 File - N Links).
* **`GET /files/:id`**: Xem chi tiết file và các link liên kết.
* **`DELETE /files/:id`**: Xóa hoàn toàn file, dọn dẹp ổ cứng và hoàn lại dung lượng tài khoản.

### 📁 C. `LinksModule` ([src/links/](file:///d:/Cloud/src/links))
* **`POST /links`**: Nhận JSON `{ file_id, title?, custom_slug?, access_mode?, password?, expiry_mode?, expires_at?, max_access_count?, team_ids?, allowed_emails? }`.
* **Slug Format**: Tự động sinh hoặc gán theo mẫu `${userId}/files/${custom_slug}`.
* **`GET /links`**: Lấy danh sách link của tôi.
* **`GET /links/:userId/files/:slug`**: Xem thông tin link.
* **`GET /links/:userId/files/:slug/download`**: Tải file trực tiếp qua stream sau khi xác thực quyền truy cập.
* **`DELETE /links/:id`**: Xóa link chia sẻ, **không làm mất file gốc**.

---

## 4. 🧪 Hướng Dẫn Kiểm Thử

```bash
# 1. Chạy toàn bộ 23 unit tests tự động
npm run test

# 2. Biên dịch dự án
npm run build

# 3. Chạy server phát triển
npm run start:dev

# 4. Mở Swagger UI để test các endpoint
# http://localhost:3000/api/docs
```
