import * as fs from 'fs';
import * as path from 'path';

/**
 * Bài tập 3.2: Node.js: npm, module và bất đồng bộ (async/await)
 * 1. Đọc một file text bằng fs.promises.readFile và in số dòng.
 * 2. Viết hàm sleep(ms) trả về Promise rồi gọi 3 lần tuần tự và song song bằng Promise.all, so sánh thời gian.
 */

/**
 * Đọc file text bằng fs.promises.readFile và trả về số dòng của file.
 */
export async function countLines(filePath: string): Promise<number> {
  const content = await fs.promises.readFile(filePath, 'utf-8');
  // Chia theo ký tự xuống dòng (\r\n hoặc \n)
  const lines = content.split(/\r?\n/);
  // Nếu file kết thúc bằng dòng trống thì trừ dòng cuối nếu cần, hoặc đếm toàn bộ dòng
  return lines.length;
}

/**
 * Hàm sleep(ms) trả về Promise sẽ giải quyết sau khoảng thời gian ms
 */
export function sleep(ms: number): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * Chạy 3 lần sleep tuần tự (Sequential)
 */
export async function runSequential(durationMs: number = 300): Promise<number> {
  const startTime = Date.now();
  console.log(`[Tuần tự] Bắt đầu gọi sleep(${durationMs}ms) lần 1...`);
  await sleep(durationMs);
  console.log(`[Tuần tự] Bắt đầu gọi sleep(${durationMs}ms) lần 2...`);
  await sleep(durationMs);
  console.log(`[Tuần tự] Bắt đầu gọi sleep(${durationMs}ms) lần 3...`);
  await sleep(durationMs);
  const elapsed = Date.now() - startTime;
  console.log(`=> [Tuần tự] Hoàn thành sau: ${elapsed} ms\n`);
  return elapsed;
}

/**
 * Chạy 3 lần sleep song song bằng Promise.all (Parallel)
 */
export async function runParallel(durationMs: number = 300): Promise<number> {
  const startTime = Date.now();
  console.log(`[Song song] Bắt đầu kích hoạt 3 tác vụ sleep(${durationMs}ms) cùng lúc bằng Promise.all...`);
  await Promise.all([sleep(durationMs), sleep(durationMs), sleep(durationMs)]);
  const elapsed = Date.now() - startTime;
  console.log(`=> [Song song] Hoàn thành sau: ${elapsed} ms\n`);
  return elapsed;
}

async function main() {
  console.log('=== BÀI TẬP 3.2 ===\n');

  // Phần 1: Đọc file text và in số dòng
  const targetFile = path.join(__dirname, 'sample.txt');
  console.log(`1. Đọc file text: ${targetFile}`);
  try {
    const linesCount = await countLines(targetFile);
    const content = await fs.promises.readFile(targetFile, 'utf-8');
    console.log('Nội dung file:');
    console.log('----------------------------------------');
    console.log(content.trimEnd());
    console.log('----------------------------------------');
    console.log(`=> Số dòng trong file: ${linesCount} dòng.\n`);
  } catch (error) {
    console.error('Lỗi khi đọc file:', error);
  }

  // Phần 2: So sánh chạy sleep tuần tự vs song song
  console.log('2. So sánh thời gian thực thi của hàm sleep(ms):');
  const sleepDuration = 200; // Mỗi lần sleep 200ms

  const seqTime = await runSequential(sleepDuration);
  const parTime = await runParallel(sleepDuration);

  console.log('--- KẾT QUẢ SO SÁNH ---');
  console.log(`- Thời gian tuần tự (3 x ${sleepDuration}ms): ${seqTime} ms (xấp xỉ ${sleepDuration * 3} ms)`);
  console.log(`- Thời gian song song (Promise.all):       ${parTime} ms (xấp xỉ ${sleepDuration} ms)`);
  console.log(`=> Chạy song song nhanh hơn xấp xỉ ${(seqTime / parTime).toFixed(2)} lần nhờ cơ chế Non-blocking I/O & Event Loop của Node.js!`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Lỗi:', err);
    process.exit(1);
  });
}
