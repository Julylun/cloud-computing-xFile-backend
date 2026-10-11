import {
    Body,
    Controller,
    Post,
    Req,
    UploadedFiles,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import {
    ApiBearerAuth,
    ApiBody,
    ApiConsumes,
    ApiOperation,
    ApiResponse,
    ApiTags,
} from '@nestjs/swagger';
import {
    type AuthenticatedRequest,
    JwtAuthGuard,
} from '../auth/jwt-auth.guard.js';
import { FileUploadInterceptor } from './file-upload.interceptor.js';
import {
    FilesService,
    type UploadBody,
} from './files.service.js';

@ApiTags('Files')
@Controller('files')
export class FilesController {
    constructor(
        private readonly filesService: FilesService,
    ) { }

    /**
     * Upload một file hoặc một folder.
     *
     * Quy trình:
     * 1. JwtAuthGuard xác thực người dùng.
     * 2. FileUploadInterceptor lưu file vào thư mục tạm.
     * 3. FilesService lưu file thường hoặc nén folder thành ZIP.
     * 4. FilesService lưu metadata vào database.
     */
    @Post()
    @UseGuards(JwtAuthGuard)
    @UseInterceptors(FileUploadInterceptor)
    @ApiBearerAuth('JWT-auth')
    @ApiConsumes('multipart/form-data')
    @ApiOperation({
        summary: 'Upload file hoặc folder',
        description:
            'Upload một file hoặc nhiều file thuộc một folder. Folder sẽ được server nén thành ZIP trước khi lưu.',
    })
    @ApiBody({
        schema: {
            type: 'object',
            required: ['file'],
            properties: {
                upload_type: {
                    type: 'string',
                    enum: ['file', 'folder'],
                    default: 'file',
                    description:
                        'Loại upload. Không truyền thì mặc định là file.',
                },

                relative_paths: {
                    type: 'string',
                    example:
                        '["documents/a.txt","documents/images/logo.png"]',
                    description:
                        'JSON array chứa đường dẫn tương đối của từng file. Chỉ bắt buộc khi upload folder.',
                },

                file: {
                    type: 'array',
                    items: {
                        type: 'string',
                        format: 'binary',
                    },
                    description:
                        'Một file thường hoặc nhiều file thuộc cùng một folder.',
                },
            },
        },
    })
    @ApiResponse({
        status: 201,
        description: 'Upload thành công',
    })
    @ApiResponse({
        status: 400,
        description:
            'Thiếu file, loại upload hoặc relative_paths không hợp lệ',
    })
    @ApiResponse({
        status: 401,
        description:
            'JWT không hợp lệ hoặc đã hết hạn',
    })
    @ApiResponse({
        status: 413,
        description:
            'Một file vượt quá giới hạn dung lượng cho phép',
    })
    upload(
        @Req() request: AuthenticatedRequest,

        // Chứa upload_type và relative_paths.
        @Body() body: UploadBody,

        // FilesInterceptor trả về một mảng file.
        @UploadedFiles()
        files: Express.Multer.File[] | undefined,
    ) {
        return this.filesService.create(
            request.user.id,
            body,
            files ?? [],
        );
    }
}
