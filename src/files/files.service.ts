import { ZipArchive } from '@archiver/archiver';
import {
    BadRequestException,
    Injectable,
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
                    'Tổng dung lượng upload không được vượt quá 500 MB',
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
        const originalName = basename(
            uploadedFile.originalname.replace(
                /\\/g,
                '/',
            ),
        );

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
                uploadedFiles.length,
            );

        /**
         * Làm sạch từng đường dẫn trước khi đưa vào ZIP.
         */
        const safeRelativePaths =
            relativePaths.map((path) =>
                this.sanitizeRelativePath(path),
            );

        /**
         * Ví dụ:
         *
         * documents/a.txt
         * documents/images/logo.png
         *
         * Folder gốc sẽ là "documents".
         */
        const rootFolderNames = new Set(
            safeRelativePaths.map(
                (path) => path.split('/')[0],
            ),
        );

        if (rootFolderNames.size !== 1) {
            throw new BadRequestException(
                'Các file phải thuộc cùng một folder gốc',
            );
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
        numberOfFiles: number,
    ): string[] {
        if (!rawRelativePaths) {
            throw new BadRequestException(
                'relative_paths là bắt buộc khi upload folder',
            );
        }

        let parsedValue: unknown;

        try {
            parsedValue = JSON.parse(
                rawRelativePaths,
            );
        } catch {
            throw new BadRequestException(
                'relative_paths phải là một JSON array hợp lệ',
            );
        }

        if (
            !Array.isArray(parsedValue) ||
            !parsedValue.every(
                (item) =>
                    typeof item === 'string',
            )
        ) {
            throw new BadRequestException(
                'relative_paths phải là một mảng chuỗi',
            );
        }

        if (
            parsedValue.length !== numberOfFiles
        ) {
            throw new BadRequestException(
                'Số relative_paths phải bằng số file được upload',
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

        /**
         * webkitRelativePath hợp lệ phải có dạng:
         *
         * folder/file.txt
         *
         * Vì vậy cần ít nhất hai thành phần.
         */
        if (segments.length < 2) {
            throw new BadRequestException(
                'Đường dẫn file phải chứa tên folder gốc',
            );
        }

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