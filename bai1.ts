/**
 * Bài tập 3.1: JavaScript và TypeScript
 * 1. Hàm totalSize(files: {size: number}[]): number trả về tổng dung lượng.
 * 2. Hàm isOverLimit(files, limitMB): kiểm tra tổng dung lượng có vượt quá limitMB hay không.
 * 3. Hàm sinh slug ngẫu nhiên 8 ký tự gồm [a-z] và [0-9].
 */

export interface FileItem {
  name?: string;
  size: number; // Kích thước tính theo byte
}

/**
 * Tính tổng dung lượng (bytes) của danh sách file
 */
export function totalSize(files: { size: number }[]): number {
  return files.reduce((acc, file) => acc + file.size, 0);
}

/**
 * Kiểm tra tổng dung lượng danh sách file có vượt quá giới hạn (limit tính theo MB) hay không.
 * 1 MB = 1024 * 1024 bytes.
 */
export function isOverLimit(files: { size: number }[], limitMB: number): boolean {
  const limitBytes = limitMB * 1024 * 1024;
  return totalSize(files) > limitBytes;
}

/**
 * Sinh chuỗi slug ngẫu nhiên độ dài tùy chọn (mặc định 8 ký tự)
 * Bao gồm các ký tự chữ thường [a-z] và số [0-9].
 */
export function generateRandomSlug(length: number = 8): string {
  const characters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let slug = '';
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * characters.length);
    slug += characters.charAt(randomIndex);
  }
  return slug;
}

// Chạy thử nghiệm và in kết quả kiểm tra
function main() {
  console.log('=== BÀI TẬP 3.1 ===\n');

  // 1. Kiểm tra totalSize và isOverLimit
  const sampleFiles: FileItem[] = [
    { name: 'document.pdf', size: 15 * 1024 * 1024 }, // 15 MB
    { name: 'image.png', size: 8 * 1024 * 1024 },      // 8 MB
    { name: 'archive.zip', size: 30 * 1024 * 1024 },   // 30 MB
  ];

  const total = totalSize(sampleFiles);
  const totalMB = (total / (1024 * 1024)).toFixed(2);
  console.log(`Danh sách file mẫu (${sampleFiles.length} file):`);
  sampleFiles.forEach(f => console.log(` - ${f.name}: ${(f.size / (1024 * 1024)).toFixed(2)} MB (${f.size} bytes)`));
  console.log(`=> Tổng dung lượng: ${total} bytes (~${totalMB} MB)`);

  const limit1 = 50; // 50 MB
  const limit2 = 100; // 100 MB
  console.log(`- Kiểm tra vượt quá giới hạn ${limit1} MB: ${isOverLimit(sampleFiles, limit1)}`);
  console.log(`- Kiểm tra vượt quá giới hạn ${limit2} MB: ${isOverLimit(sampleFiles, limit2)}`);

  // 2. Kiểm tra sinh slug ngẫu nhiên 8 ký tự
  console.log('\nSinh thử 5 slug ngẫu nhiên 8 ký tự [a-z0-9]:');
  for (let i = 1; i <= 5; i++) {
    const slug = generateRandomSlug(8);
    console.log(` [${i}] ${slug} (length: ${slug.length}, hợp lệ regex /^[a-z0-9]{8}$/: ${/^[a-z0-9]{8}$/.test(slug)})`);
  }
}

if (require.main === module) {
  main();
}
