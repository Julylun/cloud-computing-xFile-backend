# Kế hoạch Tính năng — Sheets (Cloud Storage / Link Sharing)

> Tài liệu này thay thế cho file `Group 12 - Cloud Computing - Sheets - Features.csv`.
> **Phạm vi:** chỉ giữ các tính năng có độ ưu tiên **Cao (P1)** và **Trung bình (P2)**.
> Nhóm **Thấp (P3)** được liệt kê ở mục *Ngoài phạm vi* để tham khảo, chưa triển khai.

## 1. Tổng quan

Sheets là dịch vụ lưu trữ và chia sẻ file qua **link**. Người dùng upload file, tạo link chia sẻ
có thể kiểm soát quyền truy cập (public/private/mật khẩu...), quản lý vòng đời của link
(hết hạn, vô hiệu hóa, gia hạn) và gom nhóm chia sẻ theo **team**.

Hệ thống có 2 nhóm người dùng:

| Actor | Mô tả | Quyền cơ bản |
| --- | --- | --- |
| **Guest** (khách) | Chưa đăng nhập | Chỉ tạo được link public, thời hạn ngắn, dung lượng nhỏ |
| **Signed-in user** | Đã đăng nhập | Tạo và quản lý link, tài khoản, team, dung lượng lớn hơn |

## 2. Quy ước độ ưu tiên

| Mức | Nhãn gốc | Ý nghĩa trong plan |
| --- | --- | --- |
| **P1** | `1 - Cao` | Cốt lõi — thuộc MVP, phải có |
| **P2** | `2 - Trung bình` | Mở rộng — làm sau khi MVP ổn định |
| ~~P3~~ | `3 - Thấp` | *Ngoài phạm vi* (xem mục 7) |

## 3. Phân rã tính năng theo module

### Module A — Tài khoản & Xác thực

| Mã | Tính năng | Chi tiết | Ưu tiên |
| --- | --- | --- | --- |
| A1 | Tạo tài khoản | Đăng ký user mới | P1 |
| A2 | Quên tài khoản | Khôi phục / lấy lại quyền truy cập | P1 |
| A3 | Chỉnh sửa profile — đổi tên | Cập nhật tên hiển thị | P1 |
| A4 | Đổi mật khẩu | Thay đổi mật khẩu khi đã đăng nhập | P1 |

### Module B — Tạo & Chia sẻ link

| Mã | Tính năng | Chi tiết | Ưu tiên |
| --- | --- | --- | --- |
| B1 | Tạo link (Signed-in) | Tạo link **Public / Private**, dung lượng tối đa **500MB** | P1 |
| B2 | Tạo link (Guest) | Tạo link **Public**, giới hạn thời gian **1 ngày**, file tối đa **200MB** | P1 |

### Module C — Quản lý link (Signed-in)

| Mã | Tính năng | Chi tiết | Ưu tiên |
| --- | --- | --- | --- |
| C1 | Chỉnh bảo mật | Public / Private / Mail / Team / Password | P1 |
| C2 | Xóa link | Xóa link không còn dùng | P1 |
| C3 | Chỉnh đường dẫn | Custom slug: `link.com/<user>/<mã-link>` — mọi user đã đăng nhập | P2 |
| C4 | Tạm thời vô hiệu hóa | Tắt link tạm thời nhưng không xóa | P2 |
| C5 | Hết hạn link | Hết hạn **theo thời gian** hoặc **theo số lượt truy cập / download** | P2 |
| C6 | Gia hạn link | Kéo dài vòng đời link | P2 |

### Module D — Quản lý Team (Signed-in)

| Mã | Tính năng | Chi tiết | Ưu tiên |
| --- | --- | --- | --- |
| D1 | Tạo team | Tạo nhóm để chia sẻ | P2 |
| D2 | Đổi tên team | Cập nhật tên nhóm | P2 |
| D3 | Thêm / Xóa người khỏi team | Quản lý thành viên | P2 |
| D4 | Quản lý link trong team | Quản lý link tương tự quản lý link thường (Module C) | P2 |
| D5 | Share link team | Có thời gian hết hạn + **mã QR** | P2 |
| D6 | Team role | Phân quyền thành viên | P2 |

> **Ghi chú phạm vi cho D6 (theo tài liệu gốc):**
> Nếu không đủ thời gian, giảm nhẹ yêu cầu: user chỉ cần **tạo team** như một danh bạ những người
> hay gửi file, **không cần** cơ chế phân quyền/quản lý phức tạp.

## 4. Lộ trình triển khai

### Phase 1 — MVP (toàn bộ tính năng P1)

Mục tiêu: một user có thể tạo tài khoản, upload và chia sẻ link an toàn.

1. **A1–A4** — Xác thực: đăng ký, khôi phục tài khoản, đổi tên, đổi mật khẩu.
2. **B1–B2** — Tạo link: signed-in (public/private, 500MB) và guest (public, 1 ngày, 200MB).
3. **C1** — Chỉnh bảo mật link (public/private/mail/team/password).
4. **C2** — Xóa link.

**Điều kiện hoàn thành MVP:** user tạo được link có kiểm soát quyền và xóa được link.

### Phase 2 — Mở rộng (toàn bộ tính năng P2)

Mục tiêu: quản lý vòng đời link linh hoạt và cộng tác theo nhóm.

1. **C3** — Chỉnh đường dẫn (custom slug).
2. **C4–C6** — Vô hiệu hóa tạm thời, hết hạn link, gia hạn link.
3. **D1–D3** — Tạo team, đổi tên, thêm/xóa thành viên.
4. **D4–D6** — Quản lý link trong team, share link team (hết hạn + QR), team role.

## 5. Ma trận ưu tiên (tổng hợp)

| Ưu tiên | Module | Số tính năng | Mã |
| --- | --- | --- | --- |
| **P1 — Cao** | A, B, C | 8 | A1, A2, A3, A4, B1, B2, C1, C2 |
| **P2 — Trung bình** | C, D | 10 | C3, C4, C5, C6, D1, D2, D3, D4, D5, D6 |

## 6. Phụ thuộc & Rủi ro

- **D4** phụ thuộc vào Module C (quản lý link) — nên làm Module C xong trước.
- **B2 (Guest)** cần cơ chế chống lạm dụng (giới hạn 1 ngày + 200MB) trước khi mở công khai.
- **C3 (custom slug)** dùng `users.username` làm phần đường dẫn → đổi username sẽ làm gãy link cũ, cần chốt có cho đổi username hay không.
- **D6 (team role)** là phần nặng nhất của Module D → ưu tiên cắt giảm nếu thiếu thời gian (xem ghi chú D6).

## 7. Ngoài phạm vi (P3 — chưa triển khai)

Các tính năng sau **không nằm trong plan này** (độ ưu tiên Thấp), giữ lại để tham khảo cho tương lai:

| Tính năng | Chi tiết |
| --- | --- |
| 📊 Analytics | View count, Download count, Unique visitors, Last accessed, Per-file analytics |
| 🔔 Notification | Expiry warning ("Link sẽ hết hạn trong 24h"), Team storage |
| Report link | Guest & Signed-in — ghi chú: *tạo admin nếu làm* |
