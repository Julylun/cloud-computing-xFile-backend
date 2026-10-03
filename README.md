# File Sharing Backend - Bài tập & Setup Tuần 1

Dự án phát triển hệ thống chia sẻ file (Backend với TypeScript/Node.js, NestJS, PostgreSQL, Prisma, Docker).

---

## 1. Chạy TypeScript bằng `ts-node`

Đã cấu hình môi trường Node.js + TypeScript + `ts-node` và `tsconfig.json`.

### Cách 1: Sử dụng npm scripts
```bash
# Chạy Bài tập 3.1
npm run bai1

# Chạy Bài tập 3.2
npm run bai2
```

### Cách 2: Sử dụng lệnh `ts-node` trực tiếp
```bash
# Chạy bài 1
ts-node bai1.ts

# Chạy bài 2
ts-node bai2.ts
```

*(Hoặc dùng `npx ts-node bai1.ts` / `npx ts-node bai2.ts`)*

---

## 2. Bài tập đã hoàn thành

### Bài tập 3.1: JavaScript và TypeScript cho người đã biết Java
- **File**: `bai1.ts`
- **Nội dung thực hiện**:
  1. `totalSize(files: { size: number }[]): number`: Tính tổng dung lượng các file (bytes) bằng `reduce`.
  2. `isOverLimit(files: { size: number }[], limitMB: number): boolean`: Kiểm tra tổng dung lượng có vượt quá hạn mức `limitMB` (MB) hay không.
  3. `generateRandomSlug(length: number = 8): string`: Sinh chuỗi slug ngẫu nhiên gồm 8 ký tự `[a-z0-9]`.

### Bài tập 3.2: Node.js, npm, module và bất đồng bộ (async/await)
- **File**: `bai2.ts` (kèm file văn bản mẫu `sample.txt`)
- **Nội dung thực hiện**:
  1. Đọc file text bằng `fs.promises.readFile` và đếm / in ra số dòng.
  2. `sleep(ms: number): Promise<void>`: Hàm trì hoãn bất đồng bộ trả về `Promise`.
  3. So sánh thời gian thực thi khi gọi 3 lần `sleep` **tuần tự** (mất ~3 × ms) so với **song song** qua `Promise.all` (chỉ mất ~1 × ms).

---

## 3. GitHub Actions Workflow: Hello
- **File**: `.github/workflows/hello.yml`
- **Cấu hình**: Tự động kích hoạt khi có sự kiện `push` hoặc `pull_request` (hoặc thủ công bằng `workflow_dispatch`), thực hiện in `"Hello"` trên môi trường `ubuntu-latest`.
