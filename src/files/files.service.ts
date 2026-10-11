import { Injectable } from '@nestjs/common';
import { unlink } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class FilesService {
    constructor(private readonly prisma: PrismaService) { }

    // Lưu đường dẫn file vào db
    async create(userId: number, uploadedFile: Express.Multer.File) {
        // lấy folder upload file từ env, nếu ko có thì dùng .uploads
        const uploadRoot = resolve(process.env.UPLOAD_DIR ?? './uploads');

        // chuyển đường dẫn tuyệt đối của file thành đường dẫn tương đối, sau đó chuẩn hóa dấu 
        // phân cách thư mục thành / trước khi lưu vào database.
        // Ví dụ: file đã được upload được lưu vào server: G:\OK_CLOUD\my-nest-app\uploads\10\abc123\avatar.png
        // sẽ có kết quả storageKey là: 10/abc123/avatar.png
        const storageKey = relative(uploadRoot, uploadedFile.path)
            .split(sep)
            .join('/');

        try {
            // tạo file cho user
            const [file] = await this.prisma.$transaction([
                this.prisma.file.create({
                    data: {
                        owner_id: userId,
                        original_name: uploadedFile.originalname,
                        size_bytes: BigInt(uploadedFile.size),
                        mime_type: uploadedFile.mimetype || 'application/octet-stream',
                        storage_key: storageKey,
                    },
                }),

                // update storage_used_bytes (lượng data mà user đã dùng để lưu trữ file)
                this.prisma.user.update({
                    where: {
                        id: userId,
                    },
                    data: {
                        storage_used_bytes: {
                            increment: BigInt(uploadedFile.size),
                        },
                    },
                }),
            ]);

            return {
                id: file.id,
                owner_id: file.owner_id,
                original_name: file.original_name,

                // ép kiểu sang string vì JSON không serialize trực tiếp được BigInt
                size_bytes: file.size_bytes.toString(),

                mime_type: file.mime_type,
                storage_key: file.storage_key,
                created_at: file.created_at,
            };
        } catch (error) {
            // Nếu lưu database thất bại thì xóa file vật lí đã upload
            await unlink(uploadedFile.path).catch(() => undefined);
            throw error;
        }
    }
}
