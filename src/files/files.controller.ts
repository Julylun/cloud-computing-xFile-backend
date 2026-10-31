import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    ParseIntPipe,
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
    ApiParam,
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
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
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
    @UseInterceptors(FileUploadInterceptor)
    @ApiConsumes('multipart/form-data')
    @ApiOperation({
        summary: 'Upload file hoặc folder',
        description:
            'Upload một file hoặc nhiều file thuộc một folder. Folder sẽ được server nén thành ZIP trước khi lưu. File sau khi upload thành công sẽ có ID để tạo các link chia sẻ.',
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
                        'Loại upload: "file" (upload 1 file thường) hoặc "folder" (nén thành ZIP). Mặc định là file.',
                },

                relative_paths: {
                    type: 'string',
                    description:
                        'Chỉ dùng khi upload folder: JSON array đường dẫn (VD: ["my-folder/file.pdf"]). Nếu để trống, hệ thống sẽ tự động gom các file vào folder.',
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
        @Body() body: UploadBody,
        @UploadedFiles() files: Express.Multer.File[] | undefined,
    ) {
        return this.filesService.create(
            request.user.id,
            body,
            files ?? [],
        );
    }

    /**
     * Lấy danh sách tất cả file của người dùng hiện tại (kèm danh sách links tương ứng)
     */
    @Get()
    @ApiOperation({
        summary: 'Danh sách file đã upload của tôi',
        description: 'Lấy toàn bộ file đã upload kèm danh sách các link chia sẻ đã tạo từ mỗi file (mô hình 1 File - N Links).',
    })
    @ApiResponse({
        status: 200,
        description: 'Lấy danh sách file thành công',
    })
    getMyFiles(@Req() request: AuthenticatedRequest) {
        return this.filesService.getUserFiles(request.user.id);
    }

    /**
     * Xem thông tin chi tiết một file và toàn bộ link đã tạo từ file đó
     */
    @Get(':id')
    @ApiOperation({
        summary: 'Chi tiết file và các link liên kết',
        description: 'Lấy thông tin file theo ID kèm danh sách tất cả các link chia sẻ đã tạo từ file này.',
    })
    @ApiParam({ name: 'id', type: Number, description: 'ID của file' })
    @ApiResponse({
        status: 200,
        description: 'Lấy chi tiết file thành công',
    })
    @ApiResponse({
        status: 404,
        description: 'Không tìm thấy file',
    })
    getFileDetail(
        @Req() request: AuthenticatedRequest,
        @Param('id', ParseIntPipe) id: number,
    ) {
        return this.filesService.getFileDetail(request.user.id, id);
    }

    /**
     * Xóa file (đồng thời xóa các link trỏ tới file và giải phóng dung lượng đĩa)
     */
    @Delete(':id')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Xóa file đã upload',
        description: 'Xóa hoàn toàn file khỏi hệ thống, tự động xóa các link chia sẻ liên quan và hoàn lại dung lượng lưu trữ cho tài khoản.',
    })
    @ApiParam({ name: 'id', type: Number, description: 'ID của file cần xóa' })
    @ApiResponse({
        status: 200,
        description: 'Xóa file thành công',
    })
    @ApiResponse({
        status: 404,
        description: 'Không tìm thấy file cần xóa',
    })
    deleteFile(
        @Req() request: AuthenticatedRequest,
        @Param('id', ParseIntPipe) id: number,
    ) {
        return this.filesService.deleteFile(request.user.id, id);
    }
}
