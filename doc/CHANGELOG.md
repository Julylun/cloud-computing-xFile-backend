# Nhật Ký Cập Nhật (CHANGELOG)

Tài liệu ghi lại các thay đổi, tính năng mới và thư viện đã thêm vào dự án so với mã nguồn gốc.

## [Cập nhật ngày 15/10/2026] - Khởi tạo StorageModule & LinksModule: Tạo Link Public/Private 500MB (B1), Quản lý Link (C2)

### 1. 🚀 Các tính năng & Endpoint mới
* **StorageModule (Quản lý lưu trữ đĩa an toàn)**:
  * Xử lý lưu trữ file an toàn theo cấu trúc chuẩn: `<ownerId|guest>/<uuid>/<tên-file-đã-sanitize>`.
  * Phòng chống triệt để lỗ hổng **Path Traversal** khi truy xuất đường dẫn file.
  * Tự động dọn dẹp file tạm và file mồ côi (khi quá trình ghi DB thất bại hoặc khi xóa link).
* **B1 — Tạo link chia sẻ (`POST /links`)**:
  * Yêu cầu đăng nhập (`JwtAuthGuard`).
  * Upload file dạng `multipart/form-data` qua Multer `diskStorage` (ghi theo kiểu stream xuống đĩa, không nạp 500MB vào RAM).
  * Giới hạn tối đa **500MB** (`500 * 1024 * 1024` bytes), từ chối và trả mã lỗi `413 Payload Too Large` nếu vượt quá.
  * Hỗ trợ cấu hình chế độ truy cập: `public`, `private` (hoặc `password`).
  * Tự động sinh `slug` ngẫu nhiên 8 ký tự an toàn hoặc nhận `custom_slug` do người dùng tùy biến.
  * Đồng bộ tăng dung lượng sử dụng `storage_used_bytes` của tài khoản trong database.
* **Xem danh sách và chi tiết link (`GET /links`, `GET /links/:idOrSlug`)**:
  * Trả về danh sách và chi tiết các link do người dùng tạo kèm metadata file (hỗ trợ tra cứu theo cả ID số hoặc Slug chuỗi).
* **C2 — Xóa link (`DELETE /links/:idOrSlug`)**:
  * Xóa hẳn (Hard delete) bản ghi khỏi bảng `links` và bảng `files` trong cơ sở dữ liệu.
  * Tự động xóa file vật lý trên đĩa trong thư mục `uploads/` và hoàn lại dung lượng tài khoản (`storage_used_bytes`).
  * Hỗ trợ xóa linh hoạt theo cả ID số và Slug.
* **Bộ kiểm thử tự động (Unit Tests)**:
  * Thêm `src/links/links.service.spec.ts` (7 ca test).
  * Thêm `src/users/users.service.spec.ts` (4 ca test).
  * Sửa lỗi chữ ký hàm trong `src/auth/auth.service.spec.ts`. Toàn bộ 16/16 unit tests của dự án đều vượt qua.

---

### 2. 📁 Chi tiết các file thêm mới và chỉnh sửa
* **✨ Thư mục `src/storage/` (Thêm mới)**:
  * `storage.service.ts`: Xử lý lưu trữ an toàn, sanitize tên file, chống path traversal, dọn dẹp file.
  * `storage.module.ts`: Đóng gói `StorageModule` toàn cục (`@Global()`).
* **✨ Thư mục `src/links/` (Thêm mới)**:
  * `links.controller.ts`: Các route API upload file và quản lý link (Swagger docs).
  * `links.service.ts`: Logic tạo link, transaction DB, rollback và xóa link.
  * `links.module.ts`: Đóng gói `LinksModule`.
  * `links.service.spec.ts`: Unit tests cho module Links.
  * `dto/create-link.dto.ts`: DTO tạo link kèm upload file 500MB.
  * `dto/link-response.dto.ts`: DTO chuẩn hóa kết quả trả về.
* **✨ Thư mục `src/users/`**:
  * Bổ sung file `users.service.spec.ts` kiểm thử logic Profile, đổi tên và đổi mật khẩu.
* **🛠️ File chỉnh sửa**:
  * `src/app.module.ts`: Đăng ký `StorageModule` và `LinksModule`.
  * `.gitignore`: Bổ sung bỏ qua file lock tạm thời của MS Office (`~$*`).

---

## [Cập nhật ngày 11/10/2026] - Khởi tạo UsersModule: Profile, Đổi tên (A3), Đổi mật khẩu (A4) & Thu hồi Token

### 1. 🚀 Các tính năng & Endpoint mới
* **Xem chi tiết Profile (`GET /users/me` & `GET /users/profile`)**:
  * Đọc thông tin người dùng từ cơ sở dữ liệu (`email`, `username`, `display_name`, `storage_used_bytes`, `status`).
  * Xử lý chuyển đổi `BigInt` sang `string` an toàn cho JSON.
* **Đổi tên hiển thị (`PATCH /users/me` & `PATCH /users/profile` - Mã A3)**:
  * Validate `display_name` từ 2 đến 50 ký tự.
  * Cập nhật trực tiếp vào cơ sở dữ liệu và trả về Profile mới.
* **Đổi mật khẩu an toàn (`PATCH /users/me/password` & `POST /users/change-password` - Mã A4)**:
  * So khớp mật khẩu cũ với `bcrypt.compare`.
  * Chặn mật khẩu mới trùng mật khẩu cũ; kiểm tra xác nhận mật khẩu `confirm_password`.
  * Mã hóa mật khẩu mới bằng `bcrypt.hash` (10 rounds).
  * **Thu hồi phiên cũ:** Sử dụng transaction cập nhật mật khẩu đồng thời thu hồi (`revoked_at = now()`) toàn bộ token cũ trong bảng `auth_tokens`.

---

### 2. 📁 Chi tiết các file thêm mới và chỉnh sửa
* **✨ Thư mục `src/users/` (Thêm mới)**:
  * `users.controller.ts`: Các route API và Swagger annotations.
  * `users.service.ts`: Xử lý nghiệp vụ logic và Prisma database.
  * `users.module.ts`: Đóng gói UsersModule.
  * `dto/user-profile-response.dto.ts`: Định nghĩa kiểu dữ liệu trả về của Profile.
  * `dto/update-profile.dto.ts`: Validate tên hiển thị.
  * `dto/change-password.dto.ts`: Validate mật khẩu cũ, mới và xác nhận.
* **🛠️ File chỉnh sửa**:
  * `src/app.module.ts`: Đăng ký `UsersModule`.
  * `src/auth/auth.module.ts`: Export `JwtAuthGuard` và `JwtModule` để tái sử dụng.
  * `.env`: Bổ sung cấu hình `JWT_SECRET` cho môi trường phát triển.

---

## [Cập nhật ngày 04/10/2026] - Khởi tạo Health, Swagger UI & Module Todos CRUD

### 1. 🚀 Các tính năng & Endpoint mới
* **Kiểm tra trạng thái hệ thống (`GET /health`)**:
  * Trả về tình trạng server (`status: 'ok'`), thời gian hiện tại (`timestamp`) và thời gian server đã chạy liên tục (`uptime`).
* **Tích hợp Swagger UI (`/api/docs`)**:
  * Tạo trang tài liệu API trực quan ngay trên trình duyệt tại `http://localhost:3000/api/docs`.
  * Có sẵn nút **Authorize** hỗ trợ xác thực JWT Bearer Token.
* **Module CRUD Todos (`/todos`)**:
  * Quản lý công việc mẫu (lưu trữ in-memory trong Service):
    * `GET /todos`: Lấy danh sách toàn bộ công việc.
    * `GET /todos/:id`: Lấy chi tiết 1 công việc theo mã số (ID).
    * `POST /todos`: Tạo mới công việc (bắt buộc nhập `title`, tùy chọn `description` và `completed`).
    * `PATCH /todos/:id`: Cập nhật thông tin công việc.
    * `DELETE /todos/:id`: Xóa công việc theo ID.

---

### 2. 📦 Thư viện mới đã cài đặt (`npm install`)
* **`@nestjs/swagger`**: Tạo trang giao diện và tài liệu OpenAPI / Swagger UI.
* **`class-validator` & `class-transformer`**: Kiểm tra tính hợp lệ của dữ liệu gửi lên (DTO) và tự động lọc dữ liệu thừa.

---

### 3. 📁 Chi tiết các file thêm mới và chỉnh sửa

#### ✨ File thêm mới:
* **Thư mục `src/health/`**:
  * `health.controller.ts`: Định nghĩa route `GET /health`.
  * `health.service.ts`: Xử lý logic trả về trạng thái server.
  * `health.module.ts`: Đóng gói HealthModule.
* **Thư mục `src/todos/`**:
  * `todos.controller.ts`: Định nghĩa các route CRUD cho `/todos`.
  * `todos.service.ts`: Xử lý logic và lưu trữ mảng todos trong bộ nhớ.
  * `todos.module.ts`: Đóng gói TodosModule.
  * `dto/create-todo.dto.ts`: Ràng buộc dữ liệu khi tạo todo mới.
  * `dto/update-todo.dto.ts`: Ràng buộc dữ liệu khi cập nhật todo.

#### 🛠️ File chỉnh sửa:
* **`src/main.ts`**:
  * Cấu hình Swagger UI tại đường dẫn `/api/docs`.
  * Kích hoạt `ValidationPipe` toàn cục để tự động validate DTO.
* **`src/app.module.ts`**:
  * Đăng ký thêm `HealthModule` và `TodosModule` vào mảng `imports`.
* **`package.json`**:
  * Cập nhật thêm 3 thư viện phụ thuộc: `@nestjs/swagger`, `class-validator`, `class-transformer`.

---

### 🧪 Cách kiểm tra nhanh
1. Khởi động server:
   ```bash
   npm run start:dev
   ```
2. Mở trình duyệt truy cập:
   * **Swagger UI:** `http://localhost:3000/api/docs` *(Khuyên dùng - có thể bấm test tất cả API trực tiếp)*.
   * **Endpoint Health:** `http://localhost:3000/health`.
   * **Endpoint Todos:** `http://localhost:3000/todos`.
    