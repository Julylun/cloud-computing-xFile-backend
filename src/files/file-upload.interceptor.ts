import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { diskStorage } from 'multer';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';

// kích thước tối đa của 1 file tải lên: 500MB
const MAX_FILE_SIZE = 500 * 1024 * 1024;
const uploadRoot = resolve(process.env.UPLOAD_DIR ?? './uploads');

/**
 * Hàm nhận vào một chuỗi là tên file gốc và trả về một tên file đã được xử lý.
 */
function sanitizeFilename(originalName: string): string {
  // basename: Nó dùng để lấy tên file cuối cùng từ một đường dẫn.
  const withoutControlCharacters = Array.from(
    basename(originalName),
    (character) => (character.charCodeAt(0) < 32 ? '_' : character),
  ).join('');

  // loại bỏ các kí tự đặc biệt
  const cleanedName = withoutControlCharacters
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/g, '')
    .slice(0, 150);

    // trả về tên file
  return `file-${cleanedName || 'upload'}`;
}

// Tạo Interceptor để xử lý upload file trong NestJS
// 'file' là tên field chứa file được gửi lên từ form-data
export const FileUploadInterceptor = FileInterceptor('file', {

  // cấu hình lưu file trực tiếp vào ổ đĩa của server
  storage: diskStorage({

    // Xác định thư mục sẽ lưu file upload
    // request: HTTP request từ client
    // _file: thông tin file upload (không sử dụng nên đặt dấu _)
    // callback: hàm thông báo kết quả xác định thư mục lưu file
    destination: (request, _file, callback) => {
      try {
        // Ép kiểu request thành AuthenticatedRequest
        // Để có thể truy cập thông tin user đã được xác thực
        const authenticatedRequest = request as AuthenticatedRequest;

        // Tạo đường dẫn thư mục lưu file
        // Cấu trúc: uploadRoot / userId / UUID
        // Ví dụ: uploads/123/550e8400-e29b-41d4-a716-446655440000
        const uploadDirectory = join(
          uploadRoot,                             // Thư mục gốc lưu file
          String(authenticatedRequest.user.id),   // ID của user upload file
          randomUUID(),                           // Tạo UUID ngẫu nhiên để tránh trùng thư mục
        );

        // Tạo thư mục lưu file nếu chưa tồn tại
        // recursive: true cho phép tạo cả các thư mục cha còn thiếu
        mkdirSync(uploadDirectory, { recursive: true });

        // Thông báo cho Multer rằng thư mục lưu file đã được xác định
        // null: không có lỗi
        // uploadDirectory: đường dẫn thư mục sẽ lưu file
        callback(null, uploadDirectory);
      } catch (error) {
        // Nếu xảy ra lỗi khi xác định hoặc tạo thư mục
        // Chuyển lỗi cho Multer để dừng quá trình upload
        callback(error as Error, '');
      }
    },

    // Xác định tên file sẽ được lưu trên server
    filename: (_request, file, callback) => {

      // file.originalname: tên file gốc do client gửi lên
      // sanitizeFilename(): làm sạch tên file, loại bỏ ký tự không hợp lệ
      // null: không có lỗi
      // Tham số thứ hai: tên file sau khi xử lý
      callback(null, sanitizeFilename(file.originalname));
    },
  }),

  // Cấu hình giới hạn upload
  limits: {

    // chỉ cho phép tối đa 1 file trong 1 request
    files: 1,

    // giới hạn kích thước tối đa của 1 file là 500MB
    fileSize: MAX_FILE_SIZE,
  },
});
