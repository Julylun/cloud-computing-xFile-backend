// =====================================================================
// BÀI TẬP 3.1: TYPESCRIPT CƠ BẢN (Lộ trình Backend)
// Yêu cầu:
// • Viết hàm totalSize(files: {size: number}[]): number trả về tổng dung lượng, rồi hàm isOverLimit(files, limitMB).
// • Viết hàm sinh slug ngẫu nhiên 8 ký tự gồm a-z và 0-9.
// • Chạy bằng npx ts-node bai1.ts (hoặc npx tsx bai1.ts).
// =====================================================================

// 1. Hàm tính tổng dung lượng (files: {size: number}[]): number
export function totalSize(files: { size: number }[]): number {
  return files.map((f) => f.size).reduce((a, c) => a + c, 0);
}

// 2. Hàm kiểm tra vượt giới hạn dung lượng: isOverLimit(files, limitMB)
// 1 MB = 1024 * 1024 bytes = 1,048,576 bytes
export function isOverLimit(files: { size: number }[], limitMB: number): boolean {
  const limitBytes = limitMB * 1024 * 1024;
  return totalSize(files) > limitBytes;
}

// 3. Hàm sinh slug ngẫu nhiên 8 ký tự gồm a-z và 0-9
export function generateSlug(length: number = 8): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let slug = '';
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * chars.length);
    slug += chars[randomIndex];
  }
  return slug;
}

// =====================================================================
// CHẠY THỬ NGHIỆM VÀ IN KẾT QUẢ
// =====================================================================
const files = [
  { size: 10 * 1024 * 1024 }, // 10 MB
  { size: 25 * 1024 * 1024 }, // 25 MB
  { size: 15 * 1024 * 1024 }, // 15 MB
];

const total = totalSize(files);
console.log('--- 1. TÍNH TỔNG DUNG LƯỢNG ---');
console.log('Tổng dung lượng (bytes):', total);
console.log('Tổng dung lượng (MB):', total / (1024 * 1024), 'MB');

console.log('\n--- 2. KIỂM TRA GIỚI HẠN (isOverLimit) ---');
console.log('Tổng 50MB vượt quá limit 40MB không?:', isOverLimit(files, 40));  // true
console.log('Tổng 50MB vượt quá limit 100MB không?:', isOverLimit(files, 100)); // false

console.log('\n--- 3. SINH SLUG NGẪU NHIÊN 8 KÝ TỰ (a-z, 0-9) ---');
console.log('Slug 1:', generateSlug());
console.log('Slug 2:', generateSlug());
console.log('Slug 3:', generateSlug());
