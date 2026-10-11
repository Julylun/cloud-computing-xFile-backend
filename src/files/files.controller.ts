import {
    BadRequestException,
    Controller,
    Post,
    Req,
    UploadedFile,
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
import { FilesService } from './files.service.js';

@ApiTags('Files')
@Controller('files')
export class FilesController {
    constructor(private readonly filesService: FilesService) { }

    /**
     * Upload một file cho người dùng đã xác thực.
     *
     * `JwtAuthGuard` gắn thông tin người dùng vào request.
     * `FileUploadInterceptor` kiểm tra giới hạn và lưu file xuống ổ đĩa trước
     * khi `FilesService` lưu metadata vào database.
     *
     * @param request Request chứa thông tin người dùng đã xác thực.
     * @param file File được xử lý từ field `file` của multipart/form-data.
     * @returns Metadata của file đã được lưu.
     * @throws {BadRequestException} Khi request không chứa file.
     */
    @Post()
    @UseGuards(JwtAuthGuard)
    @UseInterceptors(FileUploadInterceptor)
    @ApiBearerAuth('JWT-auth')
    @ApiConsumes('multipart/form-data')
    @ApiOperation({
        summary: 'Upload một file',
        description:
            'Upload file tối đa 500 MB cho người dùng đã đăng nhập và lưu metadata vào database.',
    })
    @ApiBody({
        schema: {
            type: 'object',
            required: ['file'],
            properties: {
                file: {
                    type: 'string',
                    format: 'binary',
                },
            },
        },
    })
    @ApiResponse({ status: 201, description: 'Upload file thành công' })
    @ApiResponse({ status: 400, description: 'Không có file trong request' })
    @ApiResponse({
        status: 401,
        description: 'JWT không hợp lệ hoặc đã hết hạn',
    })
    @ApiResponse({
        status: 413,
        description: 'File vượt quá giới hạn 500 MB',
    })
    upload(
        @Req() request: AuthenticatedRequest,
        @UploadedFile() file: Express.Multer.File | undefined,
    ) {
        if (!file) {
            throw new BadRequestException('Vui lòng chọn file cần upload');
        }

        // Lưu metadata của file vào db
        return this.filesService.create(request.user.id, file);
    }
}
