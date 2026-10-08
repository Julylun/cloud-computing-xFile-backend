# Kế hoạch Thiết kế Cơ sở dữ liệu — Sheets (bản đơn giản)

> Tài liệu này là plan thiết kế CSDL cho sản phẩm **Sheets**, bám theo file
> [Group 12 - Cloud Computing - Sheets - Plan.md](./Group%2012%20-%20Cloud%20Computing%20-%20Sheets%20-%20Plan.md).
> **Phạm vi:** chỉ phục vụ các tính năng ưu tiên **Cao (P1)** và **Trung bình (P2)**.
>
> Bản này đã **đơn giản hóa** so với bản gốc: xác thực dùng **JWT thuần + lưu hash token trong DB**,
> thêm luồng **verify email qua OTP** vào đăng ký, lược bỏ các bảng/cột không cần cho P1/P2 (xem mục 11).

## 1. Nguyên tắc thiết kế

- **Giữ tối thiểu mà vẫn đủ** cho P1/P2 — không thêm bảng khi chưa cần.
- **JWT thuần**: mỗi lần đăng nhập phát một JWT, **không** dùng access/refresh token xoay vòng.
- Token **được lưu (dạng hash) trong DB** để có thể thu hồi khi logout / đổi mật khẩu.
- DB **không lưu blob file** — file để ở object storage hoặc VPS, DB chỉ giữ metadata + `storage_key`.
- **Verify email bằng OTP** — người dùng đăng ký nhận OTP (qua mail hoặc console demo), nhập OTP cùng cookie mới kích hoạt tài khoản.

## 2. Lựa chọn công nghệ

| Hạng mục | Lựa chọn | Lý do |
| --- | --- | --- |
| Engine | **PostgreSQL** | Dữ liệu quan hệ chặt (user ↔ team ↔ link ↔ file) |
| Lưu file | **Object storage / VPS disk** | DB chỉ lưu metadata |
| Truy cập DB | `pg` + ORM (Prisma) | Type-safe với TypeScript |
| Xác thực | **JWT + bảng token trong DB** | Đơn giản, vẫn thu hồi được token |
| Verify email | **OTP + cookie** | Nhận OTP một lần, nhập OTP cùng cookie mới kích hoạt |

### 2.1 Database dùng chung trên internet

Cả nhóm dùng **một Postgres managed trên internet** — mỗi thành viên kết nối vào cùng một database
để thấy chung dữ liệu (tiện cho dev và demo). Thay vì mỗi người chạy Postgres local riêng.

**Cách hoạt động:**

- Nhà cung cấp cấp một **host public + port + user + password + database** (thường gộp thành 1 connection string).
- Mọi thành viên điền **cùng một `DATABASE_URL`** vào `.env`:
  ```
  DATABASE_URL="postgres://user:pass@host:5432/dbname?sslmode=require"
  ```
- App (qua `pg` / Prisma) kết nối ra internet tới cùng DB → ai thay đổi data cũng thấy ngay.

**Lựa chọn (đều có free tier phù hợp đồ án):**

| Dịch vụ | Free tier | Ghi chú |
| --- | --- | --- |
| **Neon** *(đang dùng)* | ~0.5GB, serverless | Postgres chuẩn, connection string đơn giản, có SQL Editor + branching trên web |
| **Tiger Cloud** | 2 service, ~750MB | Postgres managed, có console xem data |
| **Aiven** | 1GB, không cần thẻ, không hết hạn | Postgres managed, có console |

**Xem data thay đổi bằng gì:**

1. **Web console của nhà cung cấp** — SQL editor / bảng xem dữ liệu, mở trình duyệt là thấy (Neon có SQL Editor).
2. **DB GUI trên máy** — DBeaver / pgAdmin / TablePlus / extension PostgreSQL của VS Code, kết nối vào cùng host.

**Lưu ý quan trọng:**

- **Không commit `.env`** (đưa vào `.gitignore`) — connection string chứa mật khẩu.
- Luôn bật **TLS** (`sslmode=require`) vì DB nằm trên internet.
- **Chỉ một người chạy migration** tại một thời điểm để tránh xung đột schema.
- **DB dùng chung nhưng file thì không:** file lưu trên đĩa cục bộ từng máy (mục 5.6) → máy khác thấy row trong DB mà file không có ở đĩa. Demo tạm ổn, muốn dùng chung thật phải đẩy file lên object storage.
- Free tier serverless (Neon) có thể **tự ngủ khi rảnh** → truy vấn đầu tiên sẽ chậm (cold start).
- Nếu nhà cung cấp có **IP allowlist**, nhớ thêm IP của các thành viên (Neon mặc định cho kết nối qua internet).
- Một DB dùng chung rất hợp cho **demo/đồ án**; khi lên sản phẩm thật nên tách `dev` / `prod`.

## 3. Sơ đồ quan hệ (ERD)

```mermaid
erDiagram
    users ||--o{ auth_tokens : "has"
    users ||--o{ password_reset_tokens : "has"
    users ||--o{ email_verifications : "has"
    users ||--o{ files : "owns"
    users ||--o{ team_members : "joins"
    users ||--o{ teams : "owns"

    teams ||--o{ team_members : "has"
    teams ||--o{ link_teams : "shared via (N teams per link)"
    links ||--o{ link_teams : "shared to N teams"
    files ||--o{ links : "1 file → nhiều links"
    links ||--o{ link_email_allowlist : "allows"

    users {
        int id PK
        citext email UK
        citext username UK
        text password_hash
        text display_name
        user_status status
        bigint storage_used_bytes
        timestamptz deleted_at
    }
    auth_tokens {
        int id PK
        int user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }
    email_verifications {
        int id PK
        int user_id FK
        text verify_token UK
        text otp
        text ip_address
        timestamptz created_at
        timestamptz expires_at
        timestamptz used_at
    }
    password_reset_tokens {
        int id PK
        int user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }
    teams {
        int id PK
        text name
        int owner_id FK
        timestamptz deleted_at
    }
    team_members {
        int id PK
        int team_id FK
        int user_id FK
        team_role role
        timestamptz joined_at
    }
    links {
        int id PK
        int file_id FK "1 link = 1 file"
        text slug UK
        text title
        link_access_mode access_mode
        text password_hash
        link_status status
        expiry_mode expiry_mode
        timestamptz expires_at
        int max_access_count
        int access_count
        int download_count
    }
    files {
        int id PK
        int owner_id FK
        text original_name
        bigint size_bytes
        text mime_type
        text storage_key UK
        timestamptz deleted_at
    }
    link_teams {
        int link_id FK
        int team_id FK
    }
    link_email_allowlist {
        int id PK
        int link_id FK
        citext email
    }
```

## 4. Kiểu enum dùng chung

```sql
CREATE TYPE link_access_mode AS ENUM ('public', 'private', 'password');  -- C1 (team/mail → link_teams + link_email_allowlist)
CREATE TYPE link_status      AS ENUM ('active', 'disabled', 'deleted');          -- C2, C4
CREATE TYPE expiry_mode      AS ENUM ('none', 'time', 'access_count');           -- C5
CREATE TYPE team_role        AS ENUM ('owner', 'admin', 'member');               -- D6
CREATE TYPE user_status      AS ENUM ('pending', 'active', 'banned');            -- verify email
```

## 5. Định nghĩa bảng

Quy ước: khoá chính `int` (auto-increment, dùng `SERIAL`/identity), thời gian `timestamptz`; các bảng cần xoá mềm có `deleted_at`.

### 5.1 `users` — Tài khoản (A1, A3, A4, C3)

| Cột | Kiểu | Ràng buộc | Ghi chú |
| --- | --- | --- | --- |
| `id` | int | PK | |
| `email` | citext | UNIQUE, NOT NULL | Đăng nhập |
| `username` | citext | UNIQUE, NOT NULL | Handle URL `link.com/<username>/<slug>` (C3) |
| `password_hash` | text | NOT NULL | A4 |
| `display_name` | text | NOT NULL | A3 |
| `storage_used_bytes` | bigint | NOT NULL DEFAULT 0 | Theo dõi hạn mức |
| `status` | user_status | NOT NULL DEFAULT `'pending'` | Kích hoạt qua OTP |
| `deleted_at` | timestamptz | NULL | Xoá mềm |

### 5.2 `auth_tokens` — Token đăng nhập (JWT)

Thay cho bảng `sessions` cũ. Mỗi lần đăng nhập tạo **một JWT** và lưu một dòng ở đây
(**chỉ lưu hash** của token, không lưu token thô).

| Cột | Kiểu | Ràng buộc |
| --- | --- | --- |
| `id` | int | PK |
| `user_id` | int | FK → `users(id)` ON DELETE CASCADE |
| `token_hash` | text | UNIQUE, NOT NULL |
| `expires_at` | timestamptz | NOT NULL |
| `revoked_at` | timestamptz | NULL |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

**Luồng đơn giản:**

1. **Đăng nhập** → tạo JWT (chứa `user_id`, `exp`), lưu hash + `expires_at` vào bảng.
2. **Mỗi request** → xác thực chữ ký JWT, rồi tra DB: token còn tồn tại, chưa `revoked`, chưa hết hạn.
3. **Đăng xuất** → set `revoked_at` (hoặc xoá dòng).
4. **Đổi mật khẩu (A4)** → revoke **toàn bộ** token của user đó.

### 5.3 `password_reset_tokens` — Quên tài khoản (A2)

| Cột | Kiểu | Ràng buộc |
| --- | --- | --- |
| `id` | int | PK |
| `user_id` | int | FK → `users(id)` ON DELETE CASCADE |
| `token_hash` | text | UNIQUE, NOT NULL |
| `expires_at` | timestamptz | NOT NULL |
| `used_at` | timestamptz | NULL |

### 5.4 `teams` — Nhóm (D1, D2)

| Cột | Kiểu | Ràng buộc |
| --- | --- | --- |
| `id` | int | PK |
| `name` | text | NOT NULL (D2) |
| `owner_id` | int | FK → `users(id)` |
| `deleted_at` | timestamptz | NULL |

### 5.5 `team_members` — Thành viên & vai trò (D3, D6)

| Cột | Kiểu | Ràng buộc |
| --- | --- | --- |
| `id` | int | PK |
| `team_id` | int | FK → `teams(id)` ON DELETE CASCADE |
| `user_id` | int | FK → `users(id)` ON DELETE CASCADE |
| `role` | team_role | NOT NULL DEFAULT `'member'` |
| `joined_at` | timestamptz | NOT NULL DEFAULT now() |

**Ràng buộc:** `UNIQUE (team_id, user_id)`.

### 5.6 `files` — Metadata file

| Cột | Kiểu | Ràng buộc | Ghi chú |
| --- | --- | --- | --- |
| `id` | int | PK | |
| `owner_id` | int | FK → `users(id)`, NULL | NULL = Guest (B2); user đăng nhập luôn có giá trị |
| `original_name` | text | NOT NULL | |
| `size_bytes` | bigint | NOT NULL | Kiểm tra hạn mức ở app (B1/B2) |
| `mime_type` | text | NOT NULL | |
| `storage_key` | text | UNIQUE, NOT NULL | Đường dẫn **tương đối** trên server: `<owner|guest>/<uuid>/<tên-đã-sanitize>` |
| `deleted_at` | timestamptz | NULL | |

> **Quy ước lưu file trên đĩa (B1, B2)** — chốt theo mục 5.6:
> - File runtime **không** đặt trong `src/` (`nest start --watch` sẽ rebuild/restart mỗi lần upload và lẫn vào source) — dùng `uploads/` ở project root (đã có trong `.gitignore`).
> - Thư mục gốc lấy từ env `UPLOAD_DIR` (mặc định `./uploads`); `storage_key` **luôn là đường dẫn tương đối**, không lưu đường dẫn tuyệt đối — đổi sang object storage sau này chỉ cần đổi base, không sửa data.
> - Format: `<owner|guest>/<uuid>/<tên-đã-sanitize>` — ví dụ `12/9f1c4a…/bao-cao-thang-10.pdf`; file guest (B2, `owner_id` NULL) dùng thư mục gốc `guest/`.
> - Sinh `uuid` **trước** khi INSERT (không dùng `id` tự tăng) → insert 1 lần, ghi đĩa 1 lần, không phải update lại `storage_key`.
> - `tên-đã-sanitize`: bỏ ký tự phân cách đường dẫn (`/`, `\`), ký tự điều khiển, ký tự cấm của OS và cắt theo giới hạn độ dài tên file. **Giá trị trong `storage_key` phải đúng y nguyên tên trên đĩa** (không suy lại từ `original_name`, nếu không đường dẫn lúc ghi và lúc đọc sẽ lệch nhau).
> - `original_name` giữ nguyên tên gốc người dùng — **chỉ dùng để hiển thị / `Content-Disposition`**, không dùng để ghép đường dẫn.

### 5.7 `links` — Link chia sẻ (B1, B2, C1–C6, D4, D5)

| Cột | Kiểu | Ràng buộc | Ghi chú |
| --- | --- | --- | --- |
| `id` | int | PK | |
| `file_id` | int | FK → `files(id)`, NOT NULL | **1 link = 1 file** (mô hình 1-N) |
| `slug` | text | UNIQUE, NOT NULL | Mã link / custom slug (C3) |
| `title` | text | NULL | |
| `access_mode` | link_access_mode | NOT NULL | Bảo mật (C1) |
| `password_hash` | text | NULL | Khi `access_mode = 'password'` (C1) |
| `status` | link_status | NOT NULL DEFAULT `'active'` | `disabled` = C4, `deleted` = C2 |
| `expiry_mode` | expiry_mode | NOT NULL DEFAULT `'none'` | C5 |
| `expires_at` | timestamptz | NULL | Khi `expiry_mode = 'time'` |
| `max_access_count` | integer | NULL | Khi `expiry_mode = 'access_count'` |
| `access_count` | integer | NOT NULL DEFAULT 0 | Số lượt mở link |
| `download_count` | integer | NOT NULL DEFAULT 0 | Số lượt download |

> **Chủ link:** không có cột owner riêng — suy qua `links.file_id → files.owner_id` (1 nguồn sự thật).
> "Link của tôi" = link có file do mình upload; Guest (B2): `files.owner_id = NULL` → link không chủ.
> **Share cho N team + N email (D4, D5):** Một link không còn `team_id` đơn — dùng bảng **`link_teams`** (n-n) để gán nhiều team, và **`link_email_allowlist`** để thêm email ngoài team.
> **Team hold file (định nghĩa mới):** file không gắn team trực tiếp — file thuộc user upload (`owner_id`), mọi member các team được share qua **`link_teams`** cùng truy cập file qua link.

**Ràng buộc (CHECK):**

```sql
CHECK (expiry_mode = 'time' OR expires_at IS NULL)
CHECK (expiry_mode = 'access_count' OR max_access_count IS NULL)
CHECK (access_mode <> 'password' OR password_hash IS NOT NULL)
```

### 5.8 `link_teams` — Link ↔ Team (n-n) (mới)

Một link share được cho **nhiều team** đồng thời.

| Cột | Kiểu | Ràng buộc |
| --- | --- | --- |
| `link_id` | int | FK → `links(id)` ON DELETE CASCADE |
| `team_id` | int | FK → `teams(id)` ON DELETE CASCADE |

**Khoá chính:** `(link_id, team_id)`.
**Index:** `(team_id)` — tra "link của team".

> **Đã lược bỏ bảng `link_files` (n-n):** chuyển sang mô hình **1-N** — 1 link chứa đúng 1 file
> (`links.file_id`), 1 file có nhiều link (share nhóm khác nhau / cấu hình khác nhau).

### 5.9 `link_email_allowlist` — Chế độ `mail` (C1)

| Cột | Kiểu | Ràng buộc |
| --- | --- | --- |
| `id` | int | PK |
| `link_id` | int | FK → `links(id)` ON DELETE CASCADE |
| `email` | citext | NOT NULL |

**Ràng buộc:** `UNIQUE (link_id, email)`.

### 5.10 `email_verifications` — Verify email qua OTP (A1)

Mỗi dòng ứng với một lần đăng ký cần verify. Token `verify_token` được đặt vào cookie trên trình
duyệt client; OTP gửi qua mail (hoặc log console trong demo).

| Cột | Kiểu | Ràng buộc | Ghi chú |
| --- | --- | --- | --- |
| `id` | int | PK | |
| `user_id` | int | FK → `users(id)` ON DELETE CASCADE | |
| `verify_token` | text | UNIQUE, NOT NULL | Token đặt vào cookie |
| `otp` | text | NOT NULL | 6 ký tự số (plaintext cho demo) |
| `ip_address` | text | NULL | Optional — chống bruteforce |
| `created_at` | timestamptz | NOT NULL DEFAULT now() | |
| `expires_at` | timestamptz | NOT NULL | OTP hết hạn sau 10 phút |
| `used_at` | timestamptz | NULL | Đánh dấu đã dùng |

## 6. Logic suy diễn trạng thái hết hạn (C5)

Một link được coi là **hết hạn** khi:

```
expiry_mode = 'time'         AND now() >= expires_at
expiry_mode = 'access_count' AND access_count >= max_access_count
```

Gia hạn (C6) = cập nhật lại `expires_at` / `max_access_count`. **Không** cần đổi `status`.

## 7. Chỉ mục (index) đề xuất

| Bảng | Index | Phục vụ |
| --- | --- | --- |
| `users` | UNIQUE(`email`), UNIQUE(`username`) | Đăng nhập, tra URL |
| `auth_tokens` | UNIQUE(`token_hash`), (`user_id`) | Xác thực mỗi request, revoke theo user |
| `email_verifications` | UNIQUE(`verify_token`), (`user_id`) | Kiểm tra cookie verify, revoke theo user |
| `links` | UNIQUE(`slug`) | Phân giải link |
| `files` | (`owner_id`) | "Link của tôi" (join `links.file_id → files`) |
| `link_teams` | (`link_id`), (`team_id`) | Share link cho team / "link của team" |
| `links` | (`status`), (`expires_at`) | Quét link cần vô hiệu hoá / hết hạn |
| `team_members` | (`team_id`), (`user_id`) | Thành viên, "team của tôi" |
| `links` | (`file_id`) | File có những link nào |
| `password_reset_tokens` | UNIQUE(`token_hash`) | Tra token (A2) |

## 8. Truy vết tính năng ↔ bảng

| Mã | Tính năng | Bảng liên quan |
| --- | --- | --- |
| A1 | Tạo tài khoản + verify email | `users`, `email_verifications` |
| A2 | Quên tài khoản | `password_reset_tokens`, `users` |
| A3 | Đổi tên | `users.display_name` |
| A4 | Đổi mật khẩu | `users.password_hash`, `auth_tokens` (revoke hết) |
| B1 | Tạo link signed-in (500MB) | `links.file_id`, `files` |
| B2 | Tạo link guest (1 ngày, 200MB) | `files.owner_id` NULL → suy chủ link NULL |
| C1 | Chỉnh bảo mật | `links.access_mode`, `password_hash`, `link_teams`, `link_email_allowlist` |
| C2 | Xoá link | `links.status = 'deleted'` |
| C3 | Chỉnh đường dẫn | `links.slug`, `users.username` |
| C4 | Vô hiệu hoá tạm thời | `links.status = 'disabled'` |
| C5 | Hết hạn link | `links.expiry_mode`, `expires_at`, `max_access_count`, `access_count` |
| C6 | Gia hạn link | `links.expires_at` / `max_access_count` |
| D1 | Tạo team | `teams` |
| D2 | Đổi tên team | `teams.name` |
| D3 | Thêm/xoá thành viên | `team_members` |
| D4 | Quản lý link trong team | `link_teams`, `links.file_id` |
| D5 | Share link team (hạn + QR) | `link_teams` + `links` (expires_at) — QR sinh runtime |
| D6 | Team role | `team_members.role` |

## 9. Xác thực: flow đăng nhập / đăng ký / verify email

### 9.1 Đăng ký (A1)

1. Client gửi POST `/auth/register` với `{ email, username, password, display_name }`.
2. Server tạo user với `status = 'pending'` và `password_hash = hash(password)`.
3. Server tạo dòng trong `email_verifications` với:
   - `verify_token` = random 32 byte hex
   - `otp` = 6 ký tự số (plaintext cho demo, bảo mật hơn thì hash)
   - `expires_at` = now() + 10 phút
4. Server gửi OTP qua mail (sử dụng `nodemailer` với SMTP) — hoặc log OTP ra console trong demo.
5. Client nhận OTP và gửi POST `/auth/verify-otp` với `otp` trong body, trình duyệt gửi kèm cookie `verify_token`.
6. Server kiểm tra:
   - Cookie chứa `verify_token` có tồn tại không?
   - Bằng PRISMA tra `email_verifications.findUnique({ where: { verify_token } })` xem có không?
   - OTP nhập khớp với `otp` lưu trong DB không?
   - OTP chưa hết hạn (`expires_at`)?
   - OTP chưa được dùng (`used_at` == null)?
7. Nếu tất cả đúng → đánh dấu `used_at = now()` trong `email_verifications`, update `users.status = 'active'`.
8. Server có thể phát JWT đăng nhập ngay hoặc đợi client gọi `/auth/login` sau đó.

### 9.2 Đăng nhập

1. Client gửi POST `/auth/login` với `{ email, password }`.
2. Server tra user trong DB, kiểm tra password (hash), kiểm tra `status === 'active'`.
3. Nếu đúng → tạo JWT, lưu hash trong `auth_tokens`, trả về `access_token` và thông tin user (không bao gồm password_hash).

### 9.3 Verify email kết hợp với team/member và mail allowlist

- Sau khi verify email thành công, user có thể truy cập link share cho team — check member trong **bất kỳ team nào** của `link_teams`.
- Link share `team` + `mail` cùng lúc: **`link_teams`** (N team) + **`link_email_allowlist`** (N email ngoài team) — điều kiện OR. `email_verifications` không liên quan (chỉ dùng lúc đăng ký).

### 9.4 Token lưu hash

Lưu hash của JWT trong `auth_tokens.token_hash` thay vì token thô:
1. Tạo JWT, tính `sha256(JWT)`, lưu hash vào DB.
2. Mỗi request, 서버 xác thực chữ ký JWT, sau đó tra DB `auth_tokens.findUnique({ where: { token_hash } })` với hash của JWT nhận được.
3. Nếu không tìm thấy → token không hợp lệ hoặc đã bị revoke.

## 10. Quy tắc truy cập link (C1)

### 10.1 Chế độ `access_mode` + Share qua `link_teams` / `link_email_allowlist`

|access_mode|Điều kiện|
|---|---|
|`public`|Bất kỳ ai có link cũng được.|
|`private`|Chỉ owner + các team/email được share (qua `link_teams` / `link_email_allowlist`).|
|`password`|Phải nhập đúng mật khẩu (so khớp hash) — ngoài owner.|

**Share (cộng dồn — OR):** với `private`, cho phép nếu user **đã đăng nhập** và là member **bất kỳ team nào**
trong `link_teams` **HOẶC** `users.email` nằm trong `link_email_allowlist`. Chọn N team + N email cùng lúc.
>Email share chỉ có hiệu lực với email đã có tài khoản trong hệ thống (bắt buộc đăng nhập).

### 10.2 Kết hợp `team` + `mail` (N team + N email)

**Nghiệp vụ:** Sau khi upload file → tạo link, lúc share người dùng có thể:
- **Chọn N team** (qua `link_teams`) — mọi member các team đó access được.
- **Vừa thêm N email khác** (qua `link_email_allowlist`) — các email này (có thể ngoài team) cũng access được.

**Quy tắc truy cập (cộng dồn — OR):**

```
CHO PHÉP nếu:
  access_mode = 'public'                          (không cần đăng nhập)
  HOẶC  ĐÃ đăng nhập (JWT → users) VÀ:
    user.id = file.owner_id                       (chủ file = chủ link)
    HOẶC user là member của BẤT KỲ team nào trong link.link_teams
    HOẶC user.email nằm trong link.link_email_allowlist
    HOẶC (access_mode = 'password' VÀ nhập đúng mật khẩu)
```

> **Quyết định: email share phải là email trong hệ thống.**
> Check allowlist so `users.email` của user đã đăng nhập — **khách ngoài hệ thống không mở được**
> link (phải đăng ký tài khoản bằng đúng email được share trước). Không làm OTP cho khách.

**Ví dụ:** Link báo cáo tài chính share cho team Kế toán + team Giám đốc,
và thêm `cto@congty.vn` (không thuộc 2 team) vào allowlist → cả 3 bên cùng truy cập 1 link.

> File lưu theo `<owner|guest>/<uuid>/<tên-đã-sanitize>` (thuộc user upload) — **không có `files.team_id`**.
> Quyền truy cập do link quyết định: `link_teams` (N team) + `link_email_allowlist` (N email) — điều kiện OR.

### 10.3 Flow upload file → tạo link → share (user đăng nhập)

```
1. UPLOAD
   POST /files (multipart, cần JWT)
   → Sinh storage_key = '<userId>/<uuid>/<tên-đã-sanitize>'
   → Lưu file vào đĩa: <UPLOAD_DIR>/<storage_key>
   → INSERT files (owner_id=user.id, storage_key, original_name, size_bytes, mime_type)

2. TẠO LINK
   POST /links { file_id, title?, access_mode='private' }
   → INSERT links (file_id, slug=<random|custom>, ...)

3. SHARE
   PUT /links/:id/share
   body: { team_ids: [1,2], emails: ['a@x.com','b@y.com'] }
   → INSERT link_teams       × N team
   → INSERT link_email_allowlist × N email
   (hoặc DELETE để bỏ share)
```

**Đặc điểm:**
- 1 user có **nhiều link** — suy qua `files.owner_id` (user → files → links), không cột owner riêng trên link.
- 1 link share được cho **N team + N email cùng lúc** (điều kiện OR).
- 1 link = **1 file** (`links.file_id`); 1 file có **nhiều link** — share nhóm này link này, nhóm khác link khác (mỗi link cấu hình riêng: hết hạn, password, team/email share).
- File luôn thuộc user upload (`files.owner_id`, folder `<userId>/<uuid>/<tên-đã-sanitize>`) — không thuộc team trực tiếp.

### 10.4 Flow tải xuống file (xác định vị trí file)

`storage_key` là **nguồn duy nhất** cho biết file nằm ở đâu; `original_name` chỉ để đặt tên khi trả về.

```
1. TÌM LINK + FILE
   GET /links/:slug/download   (hoặc /files/:id/download khi user quản lý file của mình)
   → SELECT links.*, files.*  WHERE links.slug = :slug  (JOIN files ON files.id = links.file_id)

2. KIỂM QUYỀN (mục 10.2)
   → status = 'active', chưa hết hạn, thỏa điều kiện truy cập
   → không thỏa → 403/404 (không lộ sự tồn tại của file)

3. PHỤC HỒI ĐƯỜNG DẪN
   → abs_path = path.join(process.env.UPLOAD_DIR ?? './uploads', file.storage_key)
   → Kiểm abs_path vẫn nằm trong UPLOAD_DIR (chặn path traversal)

4. TRẢ FILE
   → res.download(abs_path, file.original_name)   ← tên hiển thị lấy từ DB, không lấy từ đĩa
   → Tăng download_count (+ access_count) bằng UPDATE có điều kiện — atomic, xem mục 6
```

> **Lưu ý với DB dùng chung (mục 2.1):** DB nằm trên internet nhưng file nằm trên **đĩa cục bộ từng máy**
> → thành viên khác thấy metadata trong DB mà file không tồn tại trên máy họ. Chấp nhận được cho demo
> (ai upload thì người đó tải được); muốn demo chung phải chuyển `storage_key` sang object storage.

## 11. Những gì đã lược bỏ / đơn giản hóa

| Bỏ / thay đổi | Lý do |
| --- | --- |
| `sessions` (access + refresh token) | Thay bằng `auth_tokens`: JWT thuần, một token, vẫn thu hồi được |
| `link_access_logs` chi tiết | Không cần cho P1/P2 — C5 chỉ dùng counter `access_count` / `download_count` trên `links`; analytics chi tiết là P3 |
| `files.checksum` | Không có tính năng nào dùng |
| `link_files` (bảng n-n) | Mô hình 1-N: 1 link = 1 file qua `links.file_id` — không cần bảng trung gian |
| `links.owner_id` | Suy qua `files.owner_id` — 1 nguồn sự thật (ai upload file người đó sở hữu link) |
| `links.is_custom_slug` | Suy ra được từ cách sinh slug |
| `users.plan` + enum `user_plan` | Không dùng gói tài khoản — mọi user đã đăng nhập có cùng quyền hạn; C3 chỉ còn là custom slug |
| `User.username` không có lịch sử thay đổi | Nếu cần đổi username, có thể thêm bảng `username_history` sau |

## 12. Câu hỏi mở / cần chốt

- Lưu **hash** của JWT hay lưu **token thô** trong `auth_tokens`? *(đề xuất: hash — an toàn hơn, không tốn thêm độ phức tạp)*
- Có cho phép **nhiều token / nhiều thiết bị** cùng lúc không? *(đề xuất: có — mỗi thiết bị một dòng)*
- `username` cố định hay cho đổi? Nếu đổi, cần bảng `username_history` để link cũ không gãy.
- Guest có cần "sở hữu" lại link sau khi đăng ký không?
- Xoá link (C2) là xoá mềm, hay xoá cả file khi không còn link nào trỏ tới? *(đề xuất: dọn file qua job khi file không còn link)*
- Verify email dùng **mail thật** (cần SMTP provider) hay **demo bằng console log**?
- Team role có đơn giản chỉ `owner` + `member` (không `admin`) không, hay cần phân quyền 3 cấp?

## 13. File schema hiện tại trong dự án

File schema thực tế trong repo:

- **[prisma/schema.prisma](prisma/schema.prisma)** — định nghĩa ORM.

> ⚠️ **Chưa áp vào Prisma (cần migrate):**
> - Thêm model `LinkTeam` (`link_teams`) — N team / link.
> - Bỏ `File.team_id`, bỏ `Link.team_id`.
> - Mô hình 1-N: **bỏ bảng `link_files`**, thêm `Link.file_id` (1 link = 1 file, 1 file nhiều link).
> - Bỏ `Link.owner_id` — chủ link suy qua `File.owner_id`.
> - Enum `LinkAccessMode` bỏ giá trị `team`, `mail` (chỉ còn `public`, `private`, `password`).
> - **Không đổi cột** `files.storage_key` — đã có sẵn trong Prisma/DB; chỉ áp **quy ước giá trị** khi viết code upload (mục 5.6, 10.3).
>
> Chạy sau khi sửa: `npx prisma migrate dev --name link_teams_share` → `npx prisma generate`.
- **[prisma/migrations/](prisma/migrations/)** — folder chứa migration đã áp dụng lên DB (Neon).
- **Không có seed script** — không dùng dữ liệu demo; tạo dữ liệu thật qua API (đăng ký → upload → tạo link) hoặc thêm tay trong Neon SQL Editor.

Sau khi sửa schema, chạy:

```bash
npx prisma migrate dev --name <tên_migration>
npx prisma generate
```

Sau đó kiểm tra DB bằng `npx prisma db pull --print` hoặc vào Neon Console SQL Editor (`\dt`).
