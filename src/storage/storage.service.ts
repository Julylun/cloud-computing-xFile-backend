import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly baseUploadDir: string;
  private readonly tempUploadDir: string;

  constructor() {
    this.baseUploadDir = path.resolve(
      process.env.UPLOAD_DIR ?? path.join(process.cwd(), 'uploads'),
    );
    this.tempUploadDir = path.join(this.baseUploadDir, 'temp');

    this.ensureDirectoryExists(this.baseUploadDir);
    this.ensureDirectoryExists(this.tempUploadDir);
  }

  /**
   * Lấy đường dẫn thư mục lưu file tạm thời
   */
  getTempUploadDir(): string {
    return this.tempUploadDir;
  }

  /**
   * Lấy đường dẫn thư mục gốc lưu trữ upload
   */
  getBaseUploadDir(): string {
    return this.baseUploadDir;
  }

  /**
   * Đảm bảo thư mục tồn tại trên ổ đĩa
   */
  private ensureDirectoryExists(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  /**
   * Khắc phục lỗi font tiếng Việt khi Multer decode dạng Latin1 thay vì UTF-8
   */
  fixFilenameEncoding(rawName: string): string {
    if (!rawName) return 'file';
    try {
      return Buffer.from(rawName, 'latin1').toString('utf8');
    } catch {
      return rawName;
    }
  }

  /**
   * Chuẩn hóa tên file: loại bỏ ký tự nguy hiểm, ngăn chặn path traversal
   */
  sanitizeFilename(rawName: string): string {
    const fixedName = this.fixFilenameEncoding(rawName);
    const ext = path.extname(fixedName).slice(0, 20); // Giới hạn độ dài đuôi file
    const base = path.basename(fixedName, ext);

    // Thay thế các ký tự không an toàn hoặc khoảng trắng
    const cleanBase = base
      .replace(/[^a-zA-Z0-9_\-\u00C0-\u024F\u1E00-\u1EFF]/g, '_')
      .replace(/_{2,}/g, '_')
      .slice(0, 100); // Giới hạn tên file tối đa 100 ký tự

    return `${cleanBase || 'file'}${ext}`;
  }

  /**
   * Di chuyển file từ thư mục tạm sang thư mục lưu trữ chính thức theo storage_key:
   * Cấu trúc: <ownerId|guest>/<uuid>/<tên-đã-sanitize>
   */
  async moveTempToStorage(
    tempFilePath: string,
    ownerId: number | 'guest',
    originalName: string,
  ): Promise<{ storageKey: string; absolutePath: string }> {
    const fileUuid = crypto.randomUUID();
    const sanitizedName = this.sanitizeFilename(originalName);
    const storageKey = `${ownerId}/${fileUuid}/${sanitizedName}`;

    const targetDirectory = path.join(this.baseUploadDir, `${ownerId}`, fileUuid);
    this.ensureDirectoryExists(targetDirectory);

    const targetAbsolutePath = path.join(targetDirectory, sanitizedName);

    try {
      // Thử dùng rename để di chuyển nhanh
      await fs.promises.rename(tempFilePath, targetAbsolutePath);
    } catch {
      // Fallback nếu khác ổ đĩa hoặc rename bị chặn: copy rồi xóa temp
      await fs.promises.copyFile(tempFilePath, targetAbsolutePath);
      await this.deleteTempFile(tempFilePath);
    }

    return {
      storageKey,
      absolutePath: targetAbsolutePath,
    };
  }

  /**
   * Chuyển đổi storage_key thành đường dẫn tuyệt đối an toàn (chống Path Traversal)
   */
  resolveAbsolutePath(storageKey: string): string {
    const targetPath = path.resolve(this.baseUploadDir, storageKey);

    // Đảm bảo đường dẫn nằm trong baseUploadDir
    if (!targetPath.startsWith(this.baseUploadDir)) {
      throw new BadRequestException('Đường dẫn file không hợp lệ (Path Traversal detected)');
    }

    return targetPath;
  }

  /**
   * Kiểm tra file có tồn tại trên đĩa không
   */
  fileExists(storageKey: string): boolean {
    try {
      const fullPath = this.resolveAbsolutePath(storageKey);
      return fs.existsSync(fullPath);
    } catch {
      return false;
    }
  }

  /**
   * Xóa file vật lý trên đĩa dựa vào storage_key
   */
  async deleteFile(storageKey: string): Promise<void> {
    try {
      const fullPath = this.resolveAbsolutePath(storageKey);
      if (fs.existsSync(fullPath)) {
        await fs.promises.unlink(fullPath);
        // Cố gắng dọn dẹp thư mục cha nếu rỗng
        const parentDir = path.dirname(fullPath);
        const filesInDir = await fs.promises.readdir(parentDir);
        if (filesInDir.length === 0) {
          await fs.promises.rmdir(parentDir);
        }
      }
    } catch (error: any) {
      this.logger.warn(`Không thể xóa file ${storageKey}: ${error?.message}`);
    }
  }

  /**
   * Xóa file tạm nếu có lỗi trong quá trình upload
   */
  async deleteTempFile(tempFilePath: string): Promise<void> {
    try {
      if (tempFilePath && fs.existsSync(tempFilePath)) {
        await fs.promises.unlink(tempFilePath);
      }
    } catch (error: any) {
      this.logger.warn(`Không thể xóa file tạm ${tempFilePath}: ${error?.message}`);
    }
  }
}
