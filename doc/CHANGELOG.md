# Nhật Ký Cập Nhật (CHANGELOG)

Tài liệu ghi lại các thay đổi, tính năng mới và thư viện đã thêm vào dự án so với mã nguồn gốc.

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
    