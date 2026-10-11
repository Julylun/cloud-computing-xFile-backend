import { FilesInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { diskStorage } from 'multer';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { MAX_FILES, MAX_UPLOAD_SIZE } from './files.constants.js';

/**
 * Request dùng trong lúc upload.
 *
 * uploadTempDirectory được thêm vào để tất cả file
 * trong cùng một request được lưu chung một thư mục tạm.
 */
type UploadRequest = AuthenticatedRequest & {
    uploadTempDirectory?: string;
};

const uploadRoot = resolve(process.env.UPLOAD_DIR ?? './uploads');

/**
 * Interceptor xử lý cả:
 * - Upload một file.
 * - Upload nhiều file thuộc một folder.
 *
 * Client gửi file bằng field có tên "file".
 */
export const FileUploadInterceptor = FilesInterceptor(
  'file',

  // Số lượng file tối đa trong một request.
  MAX_FILES,

  {
    storage: diskStorage({
      /**
       * Xác định thư mục tạm để Multer lưu file.
       *
       * Ví dụ:
       * uploads/.tmp/3/a7e8c36e-.../
       */
      destination: (
        request,
        _file,
        callback,
      ) => {
        try {
          const uploadRequest =
            request as UploadRequest;

          /**
           * Chỉ tạo UUID một lần cho mỗi request.
           *
           * Tất cả file trong cùng request sẽ dùng chung
           * uploadTempDirectory.
           */
          uploadRequest.uploadTempDirectory ??= join(
            uploadRoot,
            '.tmp',
            String(uploadRequest.user.id),
            randomUUID(),
          );

          mkdirSync(
            uploadRequest.uploadTempDirectory,
            {
              recursive: true,
            },
          );

          callback(
            null,
            uploadRequest.uploadTempDirectory,
          );
        } catch (error) {
          callback(error as Error, '');
        }
      },

      /**
       * File trong thư mục tạm không cần giữ tên gốc.
       *
       * Dùng UUID để:
       * - Tránh trùng tên.
       * - Tránh ký tự đặc biệt.
       * - Tránh người dùng gửi tên file nguy hiểm.
       */
      filename: (
        _request,
        _file,
        callback,
      ) => {
        callback(null, randomUUID());
      },
    }),

    limits: {
      /**
       * Giới hạn tổng số file trong request.
       *
       * Folder có 500 file thì giá trị được tính là 500.
       */
      files: MAX_FILES,

      /**
       * Đây là giới hạn của từng file riêng lẻ.
       *
       * Giới hạn tổng dung lượng của folder sẽ được
       * kiểm tra thêm trong FilesService.
       */
      fileSize: MAX_UPLOAD_SIZE,
    },
  },
);
