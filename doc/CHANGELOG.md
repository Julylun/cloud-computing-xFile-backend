# Nhật Ký Cập Nhật (CHANGELOG)

Tài liệu ghi lại các thay đổi, tính năng mới và thư viện đã thêm vào dự án so với mã nguồn gốc.

## [Cập nhật ngày 17/11/2026] - Bổ sung Module Quản lý Team: Quản lý Links (D4), Share Link Team kèm mã QR (D5) & Phân quyền Team Role (D6)

### 1. 🚀 Các tính năng & Endpoint mới
* **D4 — Quản lý Links trong Team**:
  * `GET /teams/:id/links`: Thành viên trong team xem toàn bộ danh sách các link được chia sẻ vào team kèm thông tin file, dung lượng, người tải lên và số lượt tải.
  * `POST /teams/:id/links`: Chia sẻ một link vào team. Chỉ chủ sở hữu link hoặc Quản trị viên/Chủ sở hữu team mới có quyền chia sẻ.
  * `DELETE /teams/:id/links/:linkId`: Gỡ link ra khỏi team (chỉ hủy liên kết trong `link_teams`, không xóa file hay link gốc). Chủ link hoặc Quản trị viên/Chủ team có quyền gỡ.
* **D5 — Share Link Team kèm mã QR (Runtime QR Generation & Scan to Download)**:
  * Cho phép thiết lập thời hạn hết hạn (`expires_at`) khi chia sẻ link vào team.
  * `GET /teams/:id/links/:linkId/qr`: Sinh mã QR code trực tiếp (runtime) chứa đường dẫn tải link trong team, trả về Data URL base64 image để hiển thị nhanh trên web/mobile kèm `download_url`.
  * `GET /teams/:id/links/:linkId/qr/image`: Stream trực tiếp file ảnh nhị phân `image/png` của mã QR để tải về hoặc nhúng thẻ `<img src="...">`.
  * `POST /teams/download-by-qr`: Thành viên trong nhóm sau khi đăng nhập có thể dán nội dung/URL quét được từ mã QR (ví dụ `http://localhost:3000/21/files/link-test-co-mat-khau` hoặc `21/files/link-test-co-mat-khau`) kèm mật khẩu (nếu có) để tải file trực tiếp về máy tính.
* **D6 — Phân quyền thành viên (Team Role)**:
  * Phân cấp 3 vai trò rõ ràng: `owner`, `admin`, `member`.
  * `PATCH /teams/:id/members/:userId/role`: Chủ sở hữu team có quyền cập nhật vai trò của thành viên thành `admin` hoặc `member`.
  * `POST /teams/:id/transfer-ownership`: Chuyển quyền chủ sở hữu (Owner) của team cho thành viên khác. Chủ cũ sẽ chuyển thành `admin`.
  * Phân quyền thực tế: Owner/Admin có quyền thêm thành viên, xóa thành viên thường, quản lý và chia sẻ links trong team; Thành viên thường (`member`) có thể xem links, chia sẻ link của mình và tự rời team.

### 2. 📦 Thư viện mới đã cài đặt
* **`qrcode`** & **`@types/qrcode`**: Thư viện sinh mã QR code hiệu năng cao, hỗ trợ sinh Data URL Base64 và PNG Buffer nhị phân.

### 3. 🧪 Kiểm thử tự động (Unit Tests)
* Mở rộng `src/teams/teams.service.spec.ts` thêm 15 ca kiểm thử mới cho D4, D5, D6 và tính năng tải file qua mã QR.
* Toàn bộ **100/100 tests** của dự án đều PASSED.

---

## [Cập nhật ngày 16/11/2026] - Tính năng Quên Mật Khẩu (Password Reset - Mã A2)

### 1. 🚀 Các tính năng & Endpoint mới
* **Yêu cầu mã OTP đặt lại mật khẩu (`POST /auth/forgot-password`)**:
  * Người dùng nhập email cần lấy lại mật khẩu.
  * Hệ thống kiểm tra tài khoản, sinh mã OTP 6 chữ số an toàn và lưu token băm SHA-256 (`token_hash`) vào bảng `password_reset_tokens`.
  * Hạn dùng OTP: **15 phút**.
  * Gửi mã OTP xác nhận qua email (MailerService); đồng thời in ra log console `[DEV OTP]` để phục vụ kiểm thử nhanh trong môi trường phát triển.
  * Tự động lưu cookie `reset_email` trong 15 phút.
* **Xác minh mã OTP (`POST /auth/verify-reset-otp`)**:
  * Hỗ trợ frontend xác minh mã OTP trước khi hiển thị màn hình nhập mật khẩu mới.
  * Tự động nhận email từ cookie `reset_email` hoặc từ body request.
* **Đặt lại mật khẩu mới (`POST /auth/reset-password`)**:
  * Người dùng gửi mã OTP, mật khẩu mới (`new_password`) và xác nhận mật khẩu (`confirm_password`).
  * Kiểm tra tính hợp lệ và hạn sử dụng của OTP trong bảng `password_reset_tokens`.
  * Mã hóa mật khẩu mới bằng `bcrypt` (10 rounds).
  * Chạy transaction Prisma:
    * Cập nhật mật khẩu mới cho tài khoản (đồng thời kích hoạt tài khoản nếu đang ở trạng thái `pending`).
    * Đánh dấu mã OTP đã sử dụng (`used_at = now()`).
    * **Bảo mật tối đa (A2 & A4):** Thu hồi toàn bộ phiên đăng nhập cũ trong bảng `auth_tokens` (`revoked_at = now()`).
    * Xóa cookie `reset_email`.

### 2. 🧪 Kiểm thử tự động (Unit Tests)
* Bổ sung đầy đủ 8 ca kiểm thử mới trong `src/auth/auth.service.spec.ts` kiểm tra toàn diện các luồng:
  * Gửi OTP thành công khi email tồn tại.
  * Từ chối khi email không tồn tại (404) hoặc tài khoản bị khóa (403).
  * Kiểm tra OTP đúng/sai/hết hạn (400).
  * Đặt lại mật khẩu thành công và revoke các JWT token cũ.
  * Từ chối khi mật khẩu xác nhận không trùng khớp.
* Toàn bộ **84/84 unit & e2e tests** của dự án đều PASSED.

---

## [Cập nhật ngày 29/10/2026] - Tái cấu trúc Kiến trúc: Mô hình 1 File - N Links, Guest Upload 50MB (24h), Format Link <userId>/files/<slug>, Fix Encoding Tiếng Việt & Ràng buộc DB

### 1. 🚀 Các tính năng & Tái cấu trúc kiến trúc cốt lõi (Core Architecture & Features)
* **Tái cấu trúc luồng người dùng: Mô hình 1 File (Folder) — N Links**:
  * Tách rời hoàn toàn quy trình 2 bước cho người dùng đã đăng nhập:
    * **Bước 1 (`FilesModule`)**: Upload file đơn lẻ hoặc folder (nén thành `.zip` trước khi lưu trên máy chủ). Trả về bản ghi metadata và `file_id`.
    * **Bước 2 (`LinksModule`)**: Người dùng tạo link chia sẻ từ `file_id` đã upload trước đó. Một file có thể sinh ra vô số link (`N Links`) cho các đối tượng khác nhau.
  * **Định dạng đường dẫn chuẩn cho User**: `<userId>/files/<custom-slug>` (ví dụ: `21/files/link-tu-do`, `21/files/nhom-a`).
  * **Chính sách phân quyền & kiểm soát tải đa dạng trên từng link**:
    * **Tải không giới hạn**: `expiry_mode: "none"`.
    * **Giới hạn số lần tải (K lần)**: `expiry_mode: "access_count"`, `max_access_count: K`. Link tự động chặn (HTTP 403 Forbidden) khi số lần tải vượt quá K lần.
    * **Giới hạn thời hạn**: `expiry_mode: "time"`, `expires_at: ISO Date`. Link tự khóa khi quá hạn.
    * **Bảo vệ bằng mật khẩu**: `access_mode: "password"`, băm `bcrypt` lưu vào `password_hash`. Khi tải file, người nhận truyền mật khẩu qua query param `?password=` hoặc header `x-link-password`.
    * **Giới hạn theo Team hoặc Email Allowlist**: Hỗ trợ liên kết `link_teams` và `link_email_allowlist`. Chỉ tài khoản thuộc team hoặc email trong danh sách mới có quyền tải.
  * **Độc lập vòng đời (Life-cycle Decoupling)**:
    * **Xóa link (`DELETE /links/:id`)**: Chỉ xóa cấu hình link tương ứng, **KHÔNG xóa file vật lý** hay ảnh hưởng đến các link khác cùng trỏ tới file đó.
    * **Xóa file gốc (`DELETE /files/:id`)**: Cascade xóa toàn bộ các links liên kết, xóa file vật lý trên đĩa và hoàn trả dung lượng `storage_used_bytes` cho tài khoản.
* **Tính năng Khách vãng lai (Guest Upload — Tối đa 50MB, Tự hủy sau 24h)**:
  * Endpoint `POST /guess/files` (hoặc `POST /links/guest`): Không cần đăng nhập, upload nhanh 1 chạm.
  * Giới hạn file tối đa **50MB** (từ chối mã 413 nếu vượt quá).
  * Tự động sinh link dạng `guess/files/<uuid>` để copy và chia sẻ ngay lập tức.
  * File thuộc khách (`owner_id = NULL`), không chiếm quota dung lượng của bất kỳ user nào.
  * Link tự động hết hạn sau 24 giờ (`expires_at = now + 24h`). Khi quá hạn, hệ thống chặn tải (HTTP 403) và tự động xóa sạch file trên đĩa cùng dữ liệu DB.
* **Hỗ trợ truy cập và stream tải file trực tiếp tại root URL**:
  * Tạo mới `UserFilesController` (`src/links/user-files.controller.ts`):
    * `GET /:userId/files/:slug`: Xem thông tin metadata link.
    * `GET /:userId/files/:slug/download`: Stream tải file trực tiếp từ trình duyệt.
  * `GuestController` (`src/links/guest.controller.ts`):
    * `GET /guess/files/:uuid`: Xem thông tin link khách.
    * `GET /guess/files/:uuid/download`: Tải file khách trực tiếp qua stream.
* **Quản lý danh sách Files & Links**:
  * `GET /files`: Lấy toàn bộ file của tài khoản, kèm danh sách tất cả các links đã tạo từ từng file.
  * `GET /files/:id`: Lấy chi tiết 1 file cùng đầy đủ danh sách link, số lượt truy cập (`access_count`), số lượt tải (`download_count`).

---

### 2. 🛡️ Các lỗi đã sửa & Tối ưu hóa hệ thống (Bug Fixes & Resiliency)
* **Sửa lỗi font tiếng Việt có dấu (UTF-8 / Mojibake)**:
  * Khắc phục triệt để lỗi khi upload file tiếng Việt (như `Yêu cầu và kế hoạch...`) bị Multer/Busboy decode theo chuẩn Latin-1 dẫn đến lỗi mã hóa file trên đĩa hoặc lỗi 500 khi ghi DB.
  * Thêm cơ chế `fixFilenameEncoding` bằng `Buffer.from(rawName, 'latin1').toString('utf8')` trong cả `StorageService` và `FilesService`.
* **Sửa lỗi 400 `relative_paths` khi upload folder**:
  * Trước đây: Nếu client gửi thiếu ngoặc kép, nháy đơn `['...']` hoặc chuỗi phân cách dấu phẩy thì `JSON.parse` ném lỗi BadRequest 400.
  * Đã tối ưu hóa: Tự động phát hiện và chuyển đổi nháy đơn sang nháy kép, tự động gom file vào folder mặc định `folder/<tên-file>` nếu người dùng để trống `relative_paths`.
* **Sửa lỗi 500 vi phạm CHECK Constraint của PostgreSQL trên bảng `links`**:
  * Database PostgreSQL có ràng buộc nghiêm ngặt:
    * `CHECK (expiry_mode = 'time' OR expires_at IS NULL)`
    * `CHECK (expiry_mode = 'access_count' OR max_access_count IS NULL)`
  * Khi test trên Swagger nếu để form mặc định thì cả `expires_at` và `max_access_count` cùng gửi lên, khiến DB ném lỗi `23514` (500 Internal Server Error).
  * Đã xử lý triệt để: Tự động gán `null` cho các trường không thuộc `expiry_mode` tương ứng trong Service; đồng thời cấu hình menu **Examples** trên Swagger UI để tiện chọn form mẫu hợp lệ.
* **Tối ưu Guard xác thực cho link công khai (`OptionalJwtAuthGuard`)**:
  * Cho phép người dùng truy cập link mà không bắt buộc phải có JWT token (để khách ngoài hệ thống vẫn mở được link public hoặc nhập mật khẩu).
  * Nếu request có Bearer token, Guard sẽ xác thực và inject thông tin user vào `req.user` để kiểm tra phân quyền nhóm / allowlist email.
* **Sửa lỗi test xác thực OTP trên Swagger UI**:
  * Bổ sung trường `email` dự phòng trong `VerifyOtpDto` và `AuthController` để khi test trên Swagger không bị phụ thuộc vào cookie trình duyệt.

---

### 3. 📁 Chi tiết các file thêm mới và chỉnh sửa
* **✨ File thêm mới**:
  * `src/auth/optional-jwt-auth.guard.ts`: Guard kiểm tra token tùy chọn (cho phép cả khách lẫn user đã đăng nhập).
  * `src/links/guest.controller.ts`: Controller phục vụ các endpoint cho khách vãng lai (`/guess/files`).
  * `src/links/user-files.controller.ts`: Controller phục vụ truy cập trực tiếp đường dẫn root `/:userId/files/:slug` và `/:userId/files/:slug/download`.
  * `src/links/dto/guest-link-response.dto.ts`: DTO trả về kết quả sau khi upload file khách.
  * `doc/GIAI_THICH_DU_AN_VA_CODE_MOI.md`: Toàn bộ tài liệu bàn giao kỹ thuật, sơ đồ luồng và giải thích kiến trúc code mới.
* **🛠️ File chỉnh sửa**:
  * `src/files/files.controller.ts` & `src/files/files.service.ts`: Nâng cấp xử lý upload, thêm API xem danh sách file kèm links (`GET /files`, `GET /files/:id`, `DELETE /files/:id`), chống lỗi UTF-8 tiếng Việt và parse `relative_paths` thông minh.
  * `src/links/links.controller.ts` & `src/links/links.service.ts`: Triển khai nghiệp vụ tạo link theo `file_id`, chuẩn hóa slug `<userId>/files/<custom-slug>`, xử lý các chế độ hết hạn tuân thủ DB constraints, đếm lượt tải và kiểm tra quyền truy cập.
  * `src/links/links.module.ts`: Đăng ký thêm `GuestController` và `UserFilesController`.
  * `src/links/dto/create-link.dto.ts` & `src/links/dto/link-response.dto.ts`: Cập nhật cấu trúc DTO tạo link và menu Examples cho Swagger UI.
  * `src/storage/storage.service.ts`: Tích hợp hàm `fixFilenameEncoding` chống lỗi font tiếng Việt.
  * `src/auth/auth.controller.ts`, `src/auth/auth.module.ts`, `src/auth/dto/verify-otp.dto.ts`: Tích hợp OptionalJwtAuthGuard và hỗ trợ verify OTP không phụ thuộc cookie.
  * `src/links/links.service.spec.ts`: Mở rộng và cập nhật bộ test suite cho LinksService (11 ca test đều passed).

---

### 4. 🧪 Trạng thái kiểm thử & Xác nhận bàn giao
* Toàn bộ **23/23 unit tests** đều vượt qua (`vitest run`).
* Lệnh biên dịch TypeScript **`npm run build`** thành công 100% không có lỗi cảnh báo.
* Đã xác minh thực tế qua Swagger UI và các lệnh curl: Upload file -> Tạo link -> Tải file -> Khóa sau K lần tải.

---

### 5. 📋 Hướng dẫn cho đồng đội tiếp tục phát triển (Roadmap for Teammates)
1. **Module Quản lý Nhóm (`TeamsModule`)**:
   * Database schema (`prisma/schema.prisma`) đã có sẵn các bảng `teams`, `team_members`, `link_teams`.
   * Cần xây dựng Controller & Service cho Teams: Tạo nhóm, mời thành viên qua email, phân quyền (Owner, Admin, Member), và hiển thị danh sách file/link được chia sẻ cho team.
2. **Cron Job dọn dẹp định kỳ (Automated Cleanup)**:
   * Cần thêm `@nestjs/schedule` để quét và tự động dọn dẹp các file rác của Guest hoặc các link đã quá hạn `expires_at` chạy định kỳ (ví dụ mỗi nửa đêm).
3. **Frontend Dashboard**:
   * Kết nối giao diện người dùng hiển thị danh sách File cá nhân, tạo nhiều link chia sẻ, sao chép link chia sẻ nhanh và giao diện tải file nhập mật khẩu.

---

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
