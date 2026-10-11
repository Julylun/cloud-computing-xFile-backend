/**
 * Số lượng file vật lý tối đa được phép gửi
 * trong một request upload.
 *
 * Ví dụ:
 * - Một file thường được tính là 1.
 * - Một folder chứa 800 file được tính là 800.
 * - Folder con không được tính, chỉ các file bên trong được tính.
 */
export const MAX_FILES = 1_000;

/**
 * 500 MB tính theo byte.
 */
export const MAX_UPLOAD_SIZE =
  500 * 1024 * 1024;