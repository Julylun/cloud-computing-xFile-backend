// =====================================================================
// BÀI TẬP 3.2: BẤT ĐỒNG BỘ VÀ PROMISE (Lộ trình Backend)
// Yêu cầu:
// • Đọc một file text bằng fs.promises.readFile và in số dòng.
// • Viết hàm sleep(ms) trả về Promise rồi gọi 3 lần tuần tự và song song bằng Promise.all, so sánh thời gian.
// =====================================================================

import * as fs from 'fs';

// 1. Đọc một file text bằng fs.promises.readFile và in số dòng
export async function readTextFileAndPrintLines(filePath: string): Promise<void> {
  try {
    const data = await fs.promises.readFile(filePath, 'utf-8');
    const lines = data.split(/\r?\n/).length;
    console.log(`=> File "${filePath}" có tổng cộng: ${lines} dòng.`);
  } catch (error: any) {
    console.error('Lỗi đọc file:', error.message);
  }
}

// 2. Viết hàm sleep(ms) trả về Promise
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 3. So sánh chạy 3 lần tuần tự vs song song bằng Promise.all
export async function compareSequentialAndParallel(): Promise<void> {
  console.log('\n--- SO SÁNH THỜI GIAN CHẠY TUẦN TỰ VS SONG SONG ---');

  // a) Gọi 3 lần tuần tự: sleep(300), sleep(500), sleep(200)
  console.time('1. Chạy TUẦN TỰ');
  await sleep(300);
  await sleep(500);
  await sleep(200);
  console.timeEnd('1. Chạy TUẦN TỰ'); // Dự kiến ~ 1000ms (300 + 500 + 200)

  // b) Gọi 3 lần song song bằng Promise.all: sleep(300), sleep(500), sleep(200)
  console.time('2. Chạy SONG SONG (Promise.all)');
  await Promise.all([sleep(300), sleep(500), sleep(200)]);
  console.timeEnd('2. Chạy SONG SONG (Promise.all)'); // Dự kiến ~ 500ms (max của 3 task)
}

// =====================================================================
// CHẠY THỬ NGHIỆM
// =====================================================================
async function main() {
  // Tạo nhanh file text mẫu 'demo.txt' với 5 dòng để kiểm tra
  const sampleFilePath = 'demo.txt';
  await fs.promises.writeFile(
    sampleFilePath,
    'Dòng 1: Dự án Cloud Computing - File Sharing\nDòng 2: Bài tập 3.2\nDòng 3: Đọc file bất đồng bộ\nDòng 4: Promise.all\nDòng 5: Kết thúc file mẫu',
  );

  // 1. Thực hiện đọc file và in số dòng
  console.log('--- 1. ĐỌC FILE VÀ IN SỐ DÒNG ---');
  await readTextFileAndPrintLines(sampleFilePath);

  // 2. So sánh tuần tự và song song
  await compareSequentialAndParallel();

  // Dọn dẹp file demo sau khi test
  await fs.promises.unlink(sampleFilePath).catch(() => {});
}

main();
