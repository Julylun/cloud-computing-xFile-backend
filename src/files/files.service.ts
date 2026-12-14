import { ZipArchive } from '@archiver/archiver';
import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import {
    mkdir,
    rename,
    rm,
    stat,
} from 'node:fs/promises';
import {
    basename,
    join,
    relative,
    resolve,
    sep,
} from 'node:path';
import { finished } from 'node:stream/promises';
import { buildEncodedSharePath } from '../common/share-url.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MAX_UPLOAD_SIZE } from './files.constants.js';

/**
 * Các field dạng text được gửi trong multipart/form-data.
 */
export interface UploadBody {
    upload_type?: string;
    relative_paths?: string;
}

@Injectable()
export class FilesService {
    private readonly uploadRoot = resolve(
        process.env.UPLOAD_DIR ?? './uploads',
    );

    constructor(
        private readonly prisma: PrismaService,
    ) { }

    /**
     * Xử lý upload file hoặc folder.
     */
    async create(
        userId: number,
        body: UploadBody,
        uploadedFiles: Express.Multer.File[],
    ) {
        /**
         * Thư mục tạm được interceptor tạo ra.
         *
         * Tất cả file trong request nằm trong thư mục này.
         */
        const temporaryDirectory =
            uploadedFiles[0]?.destination;

        /**
         * Thư mục lưu kết quả cuối cùng.
         *
         * Chỉ được gán sau khi request đã validate thành công.
         */
        let finalDirectory: string | undefined;

        try {
            if (uploadedFiles.length === 0) {
                throw new BadRequestException(
                    'Vui lòng chọn file cần upload',
                );
            }

            /**
             * Nếu client không gửi upload_type,
             * hệ thống mặc định coi đây là upload file thường.
             *
             * Điều này giúp request upload file cũ vẫn hoạt động.
             */
            const uploadType =
                body.upload_type ?? 'file';

            if (
                uploadType !== 'file' &&
                uploadType !== 'folder'
            ) {
                throw new BadRequestException(
                    'upload_type chỉ được phép là file hoặc folder',
                );
            }

            /**
             * Multer chỉ kiểm tra kích thước từng file.
             *
             * Đoạn này cộng kích thước toàn bộ file để kiểm tra
             * tổng dung lượng request.
             */
            const totalUploadedSize =
                uploadedFiles.reduce(
                    (total, file) =>
                        total + file.size,
                    0,
                );

            if (
                totalUploadedSize >
                MAX_UPLOAD_SIZE
            ) {
                throw new BadRequestException(
                    'Tổng dung lượng upload không được vượt quá 100 MB',
                );
            }

            /**
             * Mỗi lần upload có một UUID riêng.
             *
             * Ví dụ:
             * uploads/3/550e8400-e29b-41d4-a716-446655440000/
             */
            finalDirectory = join(
                this.uploadRoot,
                String(userId),
                randomUUID(),
            );

            await mkdir(finalDirectory, {
                recursive: true,
            });

            if (uploadType === 'file') {
                return await this.saveSingleFile(
                    userId,
                    uploadedFiles,
                    finalDirectory,
                );
            }

            return await this.saveFolderAsZip(
                userId,
                body,
                uploadedFiles,
                finalDirectory,
            );
        } catch (error) {
            /**
             * Nếu nén hoặc lưu database thất bại,
             * xóa thư mục kết quả để tránh file rác.
             */
            if (finalDirectory) {
                await rm(finalDirectory, {
                    recursive: true,
                    force: true,
                }).catch(() => undefined);
            }

            throw error;
        } finally {
            /**
             * Các file được interceptor lưu xuống chỉ là file tạm.
             *
             * Dù thành công hay thất bại cũng phải xóa chúng.
             */
            if (temporaryDirectory) {
                await rm(temporaryDirectory, {
                    recursive: true,
                    force: true,
                }).catch(() => undefined);
            }
        }
    }

    /**
     * Lấy danh sách toàn bộ file của người dùng (kèm danh sách links đã tạo từ file đó - Quan hệ 1 File N Links)
     */
    async getUserFiles(userId: number) {
        const files = await this.prisma.file.findMany({
            where: {
                owner_id: userId,
                deleted_at: null,
            },
            include: {
                links: {
                    where: {
                        status: { not: 'deleted' },
                    },
                    select: {
                        id: true,
                        slug: true,
                        title: true,
                        access_mode: true,
                        status: true,
                        expiry_mode: true,
                        expires_at: true,
                        max_access_count: true,
                        access_count: true,
                        download_count: true,
                        created_at: true,
                    },
                    orderBy: {
                        created_at: 'desc',
                    },
                },
            },
            orderBy: {
                created_at: 'desc',
            },
        });

        return files.map((file) => ({
            id: file.id,
            owner_id: file.owner_id,
            original_name: file.original_name,
            size_bytes: file.size_bytes.toString(),
            mime_type: file.mime_type,
            storage_key: file.storage_key,
            created_at: file.created_at,
            total_links: file.links.length,
            links: file.links.map((link) => ({
                ...link,
                share_path: buildEncodedSharePath(link.slug),
            })),
        }));
    }

    /**
     * Xem chi tiết một file kèm toàn bộ links đã tạo từ file đó
     */
    async getFileDetail(userId: number, fileId: number) {
        const file = await this.prisma.file.findFirst({
            where: {
                id: fileId,
                owner_id: userId,
                deleted_at: null,
            },
            include: {
                links: {
                    where: {
                        status: { not: 'deleted' },
                    },
                    include: {
                        link_teams: {
                            include: {
                                team: {
                                    select: {
                                        id: true,
                                        name: true,
                                    },
                                },
                            },
                        },
                        link_email_allowlist: {
                            select: {
                                email: true,
                            },
                        },
                    },
                    orderBy: {
                        created_at: 'desc',
                    },
                },
            },
        });

        if (!file) {
            throw new NotFoundException('Không tìm thấy file hoặc bạn không có quyền truy cập');
        }

        return {
            id: file.id,
            owner_id: file.owner_id,
            original_name: file.original_name,
            size_bytes: file.size_bytes.toString(),
            mime_type: file.mime_type,
            storage_key: file.storage_key,
            created_at: file.created_at,
            links: file.links.map((link) => ({
                id: link.id,
                slug: link.slug,
                title: link.title,
                access_mode: link.access_mode,
                status: link.status,
                expiry_mode: link.expiry_mode,
                expires_at: link.expires_at,
                max_access_count: link.max_access_count,
                access_count: link.access_count,
                download_count: link.download_count,
                share_path: buildEncodedSharePath(link.slug),
                teams: link.link_teams.map((t) => t.team),
                allowed_emails: link.link_email_allowlist.map((e) => e.email),
                created_at: link.created_at,
            })),
        };
    }

    /**
     * Xóa một file thuộc sở hữu của người dùng (Xóa DB, trừ dung lượng tài khoản và xóa file trên đĩa)
     */
    async deleteFile(userId: number, fileId: number) {
        const file = await this.prisma.file.findFirst({
            where: {
                id: fileId,
                owner_id: userId,
                deleted_at: null,
            },
        });

        if (!file) {
            throw new NotFoundException('Không tìm thấy file cần xóa');
        }

        // Xóa trong DB và hoàn lại dung lượng
        await this.prisma.$transaction(async (tx) => {
            // Prisma cascade sẽ tự động xóa các link trỏ tới file
            await tx.file.delete({
                where: { id: fileId },
            });

            const user = await tx.user.findUnique({
                where: { id: userId },
                select: { storage_used_bytes: true },
            });

            const currentUsed = user?.storage_used_bytes ?? 0n;
            const newUsed =
                currentUsed > file.size_bytes
                    ? currentUsed - file.size_bytes
                    : 0n;

            await tx.user.update({
                where: { id: userId },
                data: { storage_used_bytes: newUsed },
            });
        });

        // Xóa file vật lý trên đĩa
        const physicalPath = resolve(this.uploadRoot, ...file.storage_key.split('/'));
        await rm(physicalPath, { force: true }).catch(() => undefined);
        const parentDirectory = resolve(physicalPath, '..');
        await rm(parentDirectory, { recursive: true, force: true }).catch(() => undefined);

        return { message: 'Đã xóa file và toàn bộ các link liên quan thành công' };
    }

    /**
     * Xử lý upload một file bình thường.
     */
    private async saveSingleFile(
        userId: number,
        uploadedFiles: Express.Multer.File[],
        finalDirectory: string,
    ) {
        if (uploadedFiles.length !== 1) {
            throw new BadRequestException(
                'Upload file thường chỉ được gửi một file',
            );
        }

        const uploadedFile = uploadedFiles[0];

        /**
         * Chỉ lấy tên file cuối cùng.
         *
         * Ví dụ:
         * C:\Users\test\avatar.png
         * trở thành:
         * avatar.png
         */
        const rawName = basename(
            uploadedFile.originalname.replace(
                /\\/g,
                '/',
            ),
        );

        let originalName = rawName;
        try {
            originalName = Buffer.from(rawName, 'latin1').toString('utf8');
        } catch {
            originalName = rawName;
        }

        const storedFilename = `file-${this.sanitizeSegment(
            originalName,
        )}`;

        const finalPath = join(
            finalDirectory,
            storedFilename,
        );

        /**
         * Chuyển file từ thư mục tạm sang thư mục chính thức.
         */
        await rename(
            uploadedFile.path,
            finalPath,
        );

        return this.saveMetadata(
            userId,
            originalName,
            uploadedFile.size,
            uploadedFile.mimetype ||
            'application/octet-stream',
            finalPath,
        );
    }

    /**
     * Nén các file của folder thành một file ZIP.
     */
    private async saveFolderAsZip(
        userId: number,
        body: UploadBody,
        uploadedFiles: Express.Multer.File[],
        finalDirectory: string,
    ) {
        /**
         * Parse relative_paths và kiểm tra số đường dẫn
         * phải bằng đúng số file được upload.
         */
        const relativePaths =
            this.parseRelativePaths(
                body.relative_paths,
                uploadedFiles,
            );

        /**
         * Làm sạch từng đường dẫn trước khi đưa vào ZIP.
         */
        let safeRelativePaths =
            relativePaths.map((path) =>
                this.sanitizeRelativePath(path),
            );

        /**
         * Đảm bảo các file thuộc cùng một folder gốc
         */
        let rootFolderNames = new Set(
            safeRelativePaths.map(
                (path) => path.split('/')[0],
            ),
        );

        if (rootFolderNames.size !== 1) {
            safeRelativePaths = safeRelativePaths.map((path) => `folder/${path}`);
            rootFolderNames = new Set(['folder']);
        }

        /**
         * Hai tên khác nhau có thể trở thành giống nhau
         * sau khi loại bỏ ký tự đặc biệt.
         */
        if (
            new Set(safeRelativePaths).size !==
            safeRelativePaths.length
        ) {
            throw new BadRequestException(
                'Có file bị trùng đường dẫn sau khi xử lý tên',
            );
        }

        const folderName = [
            ...rootFolderNames,
        ][0];

        const zipFilename =
            `file-${folderName}.zip`;

        const zipPath = join(
            finalDirectory,
            zipFilename,
        );

        await this.createZip(
            uploadedFiles,
            safeRelativePaths,
            zipPath,
        );

        /**
         * Lấy kích thước file ZIP sau khi đã nén xong.
         *
         * Database sẽ lưu kích thước ZIP cuối cùng,
         * không lưu tổng kích thước trước khi nén.
         */
        const zipInformation =
            await stat(zipPath);

        return this.saveMetadata(
            userId,
            `${folderName}.zip`,
            zipInformation.size,
            'application/zip',
            zipPath,
        );
    }

    /**
     * Tạo file ZIP từ các file tạm.
     */
    private async createZip(
        uploadedFiles: Express.Multer.File[],
        relativePaths: string[],
        zipPath: string,
    ) {
        const output =
            createWriteStream(zipPath);

        /**
         * Level 6 cân bằng giữa tốc độ và tỷ lệ nén.
         *
         * Level 9 nén mạnh hơn nhưng tốn CPU hơn.
         */
        const archive = new ZipArchive({
            zlib: {
                level: 6,
            },
        });

        archive.pipe(output);

        /**
         * uploadedFiles[index] phải ứng với
         * relativePaths[index].
         */
        for (
            let index = 0;
            index < uploadedFiles.length;
            index += 1
        ) {
            archive.file(
                uploadedFiles[index].path,
                {
                    name: relativePaths[index],
                },
            );
        }

        try {
            /**
             * Chờ:
             * - Archiver hoàn thành việc tạo ZIP.
             * - Stream ghi xong file ZIP xuống disk.
             */
            await Promise.all([
                archive.finalize(),
                finished(output),
            ]);
        } catch (error) {
            /**
             * Đóng stream nếu quá trình nén thất bại.
             */
            output.destroy();

            throw error;
        }
    }

    /**
     * Chuyển relative_paths từ chuỗi JSON thành mảng.
     */
    private parseRelativePaths(
        rawRelativePaths: string | undefined,
        uploadedFiles: Express.Multer.File[],
    ): string[] {
        const numberOfFiles = uploadedFiles.length;

        // Nếu không gửi relative_paths hoặc chuỗi rỗng: tự động tạo đường dẫn mặc định
        if (!rawRelativePaths || !rawRelativePaths.trim()) {
            return uploadedFiles.map((file) => {
                let name = file.originalname;
                try {
                    name = Buffer.from(name, 'latin1').toString('utf8');
                } catch {
                    name = file.originalname;
                }
                const cleanName = basename(name.replace(/\\/g, '/'));
                return `folder/${cleanName}`;
            });
        }

        const trimmed = rawRelativePaths.trim();
        let parsedValue: unknown;

        try {
            parsedValue = JSON.parse(trimmed);
        } catch {
            // Thử thay thế dấu nháy đơn thành dấu nháy kép (ví dụ: ['a.txt', 'b.txt'])
            try {
                parsedValue = JSON.parse(trimmed.replace(/'/g, '"'));
            } catch {
                // Nếu người dùng nhập dạng danh sách phân cách bởi dấu phẩy hoặc chuỗi đơn
                if (trimmed.includes(',')) {
                    parsedValue = trimmed
                        .split(',')
                        .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
                        .filter(Boolean);
                } else {
                    parsedValue = [trimmed.replace(/^['"]|['"]$/g, '')];
                }
            }
        }

        if (
            !Array.isArray(parsedValue) ||
            !parsedValue.every(
                (item) =>
                    typeof item === 'string',
            )
        ) {
            throw new BadRequestException(
                'relative_paths phải là một mảng chuỗi (ví dụ: ["folder/file1.txt", "folder/file2.txt"])',
            );
        }

        // Nếu người dùng chỉ truyền 1 tên thư mục cha mà upload nhiều file
        if (parsedValue.length === 1 && numberOfFiles > 1) {
            const rootPrefix = parsedValue[0].replace(/\/+$/, '');
            return uploadedFiles.map((file) => {
                let name = file.originalname;
                try {
                    name = Buffer.from(name, 'latin1').toString('utf8');
                } catch {
                    name = file.originalname;
                }
                const cleanName = basename(name.replace(/\\/g, '/'));
                return `${rootPrefix}/${cleanName}`;
            });
        }

        if (
            parsedValue.length !== numberOfFiles
        ) {
            throw new BadRequestException(
                `Số relative_paths (${parsedValue.length}) phải bằng số file được upload (${numberOfFiles}). Bạn có thể để trống trường này để hệ thống tự động gom vào folder.`,
            );
        }

        return parsedValue;
    }

    /**
     * Kiểm tra và làm sạch đường dẫn bên trong ZIP.
     *
     * Ngăn các đường dẫn nguy hiểm như:
     * ../secret.txt
     * /etc/passwd
     * C:/Windows/file.txt
     */
    private sanitizeRelativePath(
        inputPath: string,
    ): string {
        const normalizedPath =
            inputPath.replace(/\\/g, '/');

        if (
            normalizedPath.startsWith('/') ||
            /^[a-zA-Z]:\//.test(normalizedPath)
        ) {
            throw new BadRequestException(
                'Không chấp nhận đường dẫn tuyệt đối',
            );
        }

        const segments = normalizedPath
            .split('/')
            .filter(Boolean);

        if (
            segments.some(
                (segment) =>
                    segment === '.' ||
                    segment === '..',
            )
        ) {
            throw new BadRequestException(
                'Đường dẫn file trong folder không hợp lệ',
            );
        }

        /**
         * Nếu chỉ có tên file (1 segment), tự động thêm 'folder' làm thư mục gốc
         */
        if (segments.length < 2) {
            segments.unshift('folder');
        }

        return segments
            .map((segment) =>
                this.sanitizeSegment(segment),
            )
            .join('/');
    }

    /**
     * Làm sạch một thành phần của tên file hoặc folder.
     */
    private sanitizeSegment(
        value: string,
    ): string {
        /**
         * Thay control character bằng dấu gạch dưới.
         */
        const withoutControlCharacters =
            Array.from(
                value,
                (character) =>
                    character.charCodeAt(0) < 32
                        ? '_'
                        : character,
            ).join('');

        /**
         * Loại bỏ ký tự không hợp lệ trong tên file.
         */
        const cleanedName =
            withoutControlCharacters
                .replace(/[<>:"/\\|?*]/g, '_')
                .replace(/[. ]+$/g, '')
                .slice(0, 150);

        return cleanedName || 'item';
    }

    /**
     * Lưu metadata file vào database và tăng dung lượng
     * đã sử dụng của user.
     */
    private async saveMetadata(
        userId: number,
        originalName: string,
        sizeBytes: number,
        mimeType: string,
        finalPath: string,
    ) {
        /**
         * Chuyển đường dẫn tuyệt đối thành storage_key.
         *
         * Ví dụ:
         * G:\project\uploads\3\uuid\file-a.zip
         *
         * thành:
         * 3/uuid/file-a.zip
         */
        const storageKey = relative(
            this.uploadRoot,
            finalPath,
        )
            .split(sep)
            .join('/');

        /**
         * Hai thao tác phải cùng thành công hoặc cùng rollback:
         * - Tạo metadata file.
         * - Tăng storage_used_bytes của user.
         */
        const [file] =
            await this.prisma.$transaction([
                this.prisma.file.create({
                    data: {
                        owner_id: userId,
                        original_name: originalName,
                        size_bytes: BigInt(sizeBytes),
                        mime_type: mimeType,
                        storage_key: storageKey,
                    },
                }),

                this.prisma.user.update({
                    where: {
                        id: userId,
                    },
                    data: {
                        storage_used_bytes: {
                            increment:
                                BigInt(sizeBytes),
                        },
                    },
                }),
            ]);

        return {
            id: file.id,
            owner_id: file.owner_id,
            original_name:
                file.original_name,

            // BigInt không serialize trực tiếp sang JSON được.
            size_bytes:
                file.size_bytes.toString(),

            mime_type: file.mime_type,
            storage_key: file.storage_key,
            created_at: file.created_at,
        };
    }
}
