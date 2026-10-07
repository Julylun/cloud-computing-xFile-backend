# Kế hoạch Thiết kế Cơ sở dữ liệu — Sheets (bản đơn giản)

> Tài liệu này là plan thiết kế CSDL cho sản phẩm **Sheets**, bám theo file
> [Group 12 - Cloud Computing - Sheets - Plan.md](./Group%2012%20-%20Cloud%20Computing%20-%20Sheets%20-%20Plan.md).
> **Phạm vi:** chỉ phục vụ các tính năng ưu tiên **Cao (P1)** và **Trung bình (P2)**.
>
> Bản này đã **đơn giản hoá** so với thiết kế trước: xác thực dùng **JWT thuần + lưu token trong DB**,
> và lược bỏ các bảng/cột không cần cho P1/P2 (xem mục 9).

## 1. Nguyên tắc thiết kế

- **Giữ tối thiểu mà vẫn đủ** cho P1/P2 — không thêm bảng khi chưa cần.
- **JWT thuần**: mỗi lần đăng nhập phát một JWT, **không** dùng access/refresh token xoay vòng.
- Token **được lưu (dạng hash) trong DB** để có thể thu hồi khi logout / đổi mật khẩu.
- DB **không lưu blob file** — file để ở object storage, DB chỉ giữ metadata + `storage_key`.

## 2. Lựa chọn công nghệ

| Hạng mục | Lựa chọn | Lý do |
| --- | --- | --- |
| Engine | **PostgreSQL** | Dữ liệu quan hệ chặt (user ↔ team ↔ link ↔ file) |
| Lưu file | **Object storage** (S3-compatible) | DB chỉ lưu metadata |
| Truy cập DB | `pg` + ORM (Prisma / Drizzle) | Type-safe với TypeScript |
| Xác thực | **JWT + bảng token trong DB** | Đơn giản, vẫn thu hồi được token |

### 2.1 Database dùng chung trên internet

Cả nhóm dùng **một Postgres managed trên internet** — mỗi thành viên kết nối vào cùng một database
để thấy chung dữ liệu (tiện cho dev và demo). Thay vì mỗi người chạy Postgres local riêng.

**Cách hoạt động:**

- Nhà cung cấp cấp một **host public + port + user + password + database** (thường gộp thành 1 connection string).
- Mọi thành viên điền **cùng một `DATABASE_URL`** vào `.env`:
  ```
  DATABASE_URL="postgres://user:pass@host:5432/dbname?sslmode=require"
  ```
- App (qua `pg` / Prisma / Drizzle) kết nối ra internet tới cùng DB → ai thay đổi data cũng thấy ngay.

**Lựa chọn (đều có free tier phù hợp đồ án):**

| Dịch vụ | Free tier | Ghi chú |
| --- | --- | --- |
| **Neon** *(đề xuất)* | ~0.5GB, serverless | Postgres chuẩn, connection string đơn giản, có SQL Editor + branching trên web |
| **Tiger Cloud** | 2 service, ~750MB | Postgres managed, có console xem data |
| **Aiven** | 1GB, không cần thẻ, không hết hạn | Postgres managed, có console |
| **Crunchy Bridge** | (trả phí) | Postgres "chuẩn" do core contributor làm |

**Xem data thay đổi bằng gì:**

1. **Web console của nhà cung cấp** — SQL editor / bảng xem dữ liệu, mở trình duyệt là thấy (Neon có SQL Editor).
2. **DB GUI trên máy** — DBeaver / pgAdmin / TablePlus / extension PostgreSQL của VS Code, kết nối vào cùng host.

**Lưu ý quan trọng:**

- **Không commit `.env`** (đưa vào `.gitignore`) — connection string chứa mật khẩu.
- Luôn bật **TLS** (`sslmode=require`) vì DB nằm trên internet.
- **Chỉ một người chạy migration** tại một thời điểm để tránh xung đột schema.
- Free tier serverless (Neon) có thể **tự ngủ khi rảnh** → truy vấn đầu tiên sẽ chậm (cold start).
- Nếu nhà cung cấp có **IP allowlist**, nhớ thêm IP của các thành viên (Neon mặc định cho kết nối qua internet).
- Một DB dùng chung rất hợp cho **demo/đồ án**; khi lên sản phẩm thật nên tách `dev` / `prod`.

## 3. Sơ đồ quan hệ (ERD)

```mermaid
erDiagram
    users ||--o{ auth_tokens : "has"
    users ||--o{ password_reset_tokens : "has"
    users ||--o{ files : "owns"
    users ||--o{ links : "owns"
    users ||--o{ team_members : "joins"
    users ||--o{ teams : "owns"

    teams ||--o{ team_members : "has"
    teams ||--o{ links : "shares"
    teams ||--o{ files : "holds"

    links ||--o{ link_files : "contains"
    files ||--o{ link_files : "appears in"
    links ||--o{ link_email_allowlist : "allows"

    users {
        id int PK
        email citext UK
        username citext UK
        password_hash text
        display_name text
        plan user_plan
        storage_used_bytes bigint
    }
    auth_tokens {
        id int PK
        user_id int FK
        token_hash text UK
        expires_at timestamptz
        revoked_at timestamptz
    }
    teams {
        id int PK
        name text
        owner_id int FK
    }
    team_members {
        id int PK
        team_id int FK
        user_id int FK
        role team_role
    }
    links {
        id int PK
        owner_id int FK "null = guest"
        team_id int FK "null = personal"
        slug text UK
        access_mode link_access_mode
        status link_status
        expiry_mode expiry_mode
        expires_at timestamptz
        max_access_count integer
        access_count integer
        download_count integer
    }
    files {
        id int PK
        owner_id int FK
        team_id int FK
        original_name text
        size_bytes bigint
        storage_key text UK
    }
    link_files {
        link_id int FK
        file_id int FK
    }
    link_email_allowlist {
        id int PK
        link_id int FK
        email citext
    }
    password_reset_tokens {
        id int PK
        user_id int FK
        token_hash text UK
        expires_at timestamptz
    }
```

## 4. Kiểu enum dùng chung

```sql
CREATE TYPE user_plan        AS ENUM ('free', 'premium');                       -- C3
CREATE TYPE link_access_mode AS ENUM ('public', 'private', 'mail', 'team', 'password'); -- C1
CREATE TYPE link_status      AS ENUM ('active', 'disabled', 'deleted');         -- C2, C4
CREATE TYPE expiry_mode      AS ENUM ('none', 'time', 'access_count');          -- C5
CREATE TYPE team_role        AS ENUM ('owner', 'admin', 'member');              -- D6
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
| `plan` | user_plan | NOT NULL DEFAULT `'free'` | premium/non-premium (C3) |
| `storage_used_bytes` | bigint | NOT NULL DEFAULT 0 | Theo dõi hạn mức |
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
| `owner_id` | int | FK → `users(id)`, NULL | NULL = file của Guest (B2) |
| `team_id` | int | FK → `teams(id)`, NULL | file thuộc team (D4) |
| `original_name` | text | NOT NULL | |
| `size_bytes` | bigint | NOT NULL | Kiểm tra hạn mức ở app (B1/B2) |
| `mime_type` | text | NOT NULL | |
| `storage_key` | text | UNIQUE, NOT NULL | Trỏ tới object storage |
| `deleted_at` | timestamptz | NULL | |

### 5.7 `links` — Link chia sẻ (B1, B2, C1–C6, D4, D5)

| Cột | Kiểu | Ràng buộc | Ghi chú |
| --- | --- | --- | --- |
| `id` | int | PK | |
| `owner_id` | int | FK → `users(id)`, NULL | NULL = Guest (B2) |
| `team_id` | int | FK → `teams(id)`, NULL | link trong team (D4, D5) |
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

**Ràng buộc (CHECK):**

```sql
CHECK (expiry_mode = 'time' OR expires_at IS NULL)
CHECK (expiry_mode = 'access_count' OR max_access_count IS NULL)
CHECK (access_mode <> 'password' OR password_hash IS NOT NULL)
```

### 5.8 `link_files` — Link ↔ File (n-n)

| Cột | Kiểu | Ràng buộc |
| --- | --- | --- |
| `link_id` | int | FK → `links(id)` ON DELETE CASCADE |
| `file_id` | int | FK → `files(id)` ON DELETE CASCADE |

**Khoá chính:** `(link_id, file_id)`.

### 5.9 `link_email_allowlist` — Chế độ `mail` (C1)

| Cột | Kiểu | Ràng buộc |
| --- | --- | --- |
| `id` | int | PK |
| `link_id` | int | FK → `links(id)` ON DELETE CASCADE |
| `email` | citext | NOT NULL |

**Ràng buộc:** `UNIQUE (link_id, email)`.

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
| `links` | UNIQUE(`slug`) | Phân giải link |
| `links` | (`owner_id`), (`team_id`) | "Link của tôi", "Link của team" |
| `links` | (`status`), (`expires_at`) | Quét link cần vô hiệu hoá / hết hạn |
| `team_members` | (`team_id`), (`user_id`) | Thành viên, "team của tôi" |
| `link_files` | (`file_id`) | File xuất hiện ở link nào |
| `password_reset_tokens` | UNIQUE(`token_hash`) | Tra token (A2) |

## 8. Truy vết tính năng ↔ bảng

| Mã | Tính năng | Bảng liên quan |
| --- | --- | --- |
| A1 | Tạo tài khoản | `users` |
| A2 | Quên tài khoản | `password_reset_tokens`, `users` |
| A3 | Đổi tên | `users.display_name` |
| A4 | Đổi mật khẩu | `users.password_hash`, `auth_tokens` (revoke hết) |
| B1 | Tạo link signed-in (500MB) | `links`, `files`, `link_files` |
| B2 | Tạo link guest (1 ngày, 200MB) | `links` (owner NULL), `files` (owner NULL) |
| C1 | Chỉnh bảo mật | `links.access_mode`, `password_hash`, `link_email_allowlist`, `team_id` |
| C2 | Xoá link | `links.status = 'deleted'` |
| C3 | Chỉnh đường dẫn | `links.slug`, `users.username`, `users.plan` |
| C4 | Vô hiệu hoá tạm thời | `links.status = 'disabled'` |
| C5 | Hết hạn link | `links.expiry_mode`, `expires_at`, `max_access_count`, `access_count` |
| C6 | Gia hạn link | `links.expires_at` / `max_access_count` |
| D1 | Tạo team | `teams` |
| D2 | Đổi tên team | `teams.name` |
| D3 | Thêm/xoá thành viên | `team_members` |
| D4 | Quản lý link trong team | `links.team_id`, `files.team_id` |
| D5 | Share link team (hạn + QR) | `links` (team_id + expires_at) — QR sinh runtime |
| D6 | Team role | `team_members.role` |

## 9. Những gì đã lược bỏ (so với bản trước)

| Bỏ | Lý do |
| --- | --- |
| `sessions` (access + refresh token) | Thay bằng `auth_tokens`: JWT thuần, một token, vẫn thu hồi được |
| `link_access_logs` | Không cần cho P1/P2 — C5 chỉ dùng counter `access_count` / `download_count` trên `links`; analytics chi tiết là P3 |
| `files.checksum` | Không có tính năng nào dùng |
| `link_files.position` | Không có yêu cầu sắp xếp file |
| `links.is_custom_slug` | Suy ra được từ `users.plan` + cách sinh slug |

## 10. Câu hỏi mở / cần chốt

- Lưu **hash** của JWT hay lưu **token thô** trong `auth_tokens`? *(đề xuất: hash — an toàn hơn, không tốn thêm độ phức tạp)*
- Có cho phép **nhiều token / nhiều thiết bị** cùng lúc không? *(đề xuất: có — mỗi thiết bị một dòng)*
- `username` cố định hay cho đổi? Nếu đổi, cần bảng `username_history` để link cũ không gãy.
- Guest có cần "sở hữu" lại link sau khi đăng ký không?
- Gói premium giới hạn theo **dung lượng** hay theo **số link / slug tuỳ chỉnh**?
- Xoá link (C2) là xoá mềm, hay xoá cả file khi không còn link tham chiếu? *(đề xuất: dọn file qua job khi `link_files` trống)*
