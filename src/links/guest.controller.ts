import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { Request } from 'express';
import { diskStorage } from 'multer';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolveFrontendBaseUrl } from '../common/share-url.util.js';
import { GuestLinkResponseDto } from './dto/guest-link-response.dto.js';
import { LinkResponseDto } from './dto/link-response.dto.js';
import { LinksService } from './links.service.js';

const baseUploadDir = path.resolve(
  process.env.UPLOAD_DIR ?? path.join(process.cwd(), 'uploads'),
);
const tempDir = path.join(baseUploadDir, 'temp');
if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir, { recursive: true });
}

const guestMulterOptions = {
  storage: diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, tempDir);
    },
    filename: (_req, _file, cb) => {
      const uniqueId = crypto.randomUUID();
      cb(null, uniqueId);
    },
  }),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
};

@ApiTags('Guest Files')
@Controller('guess')
export class GuestController {
  constructor(private readonly linksService: LinksService) {}

  /**
   * B2 — Khách (Guest) upload file tối đa 50MB: Tự động cấp link copy dạng guess/files/<uuid> (Hết hạn sau 24h)
   */
  @Post('files')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'B2 — Upload file cho khách vãng lai (Guest) tối đa 50MB (Hết hạn sau 24h)',
    description:
      'Người dùng chưa đăng nhập upload file (tối đa 50MB). Hệ thống tự động lưu file và sinh ngay link chia sẻ dạng /guess/files/<uuid> có hạn trong vòng 24 giờ để copy.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'File cần upload (dung lượng tối đa 50MB)',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Upload thành công, trả về link chia sẻ để copy',
    type: GuestLinkResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Thiếu file tải lên',
  })
  @ApiResponse({
    status: 413,
    description: 'Dung lượng file vượt quá giới hạn 50MB',
  })
  @UseInterceptors(FileInterceptor('file', guestMulterOptions))
  async uploadGuestFile(
    @UploadedFile() file: Express.Multer.File,
    @Req() request: Request,
  ): Promise<GuestLinkResponseDto> {
    return this.linksService.createGuestLink(file, resolveFrontendBaseUrl(request));
  }

  /**
   * Xem thông tin link chia sẻ của khách
   */
  @Get('files/:uuid')
  @ApiOperation({
    summary: 'Xem thông tin link chia sẻ của khách theo format guess/files/<uuid>',
    description: 'Lấy thông tin file và thời gian hết hạn của link khách.',
  })
  @ApiParam({
    name: 'uuid',
    type: String,
    description: 'Chỉ điền mã UUID (Ví dụ: 4536b335-2db8-4817-9f05-4ce5e4fcabb8). Hệ thống cũng tự xử lý nếu bạn dán cả đường dẫn.',
    example: '4536b335-2db8-4817-9f05-4ce5e4fcabb8',
  })
  @ApiResponse({
    status: 200,
    description: 'Thông tin link chia sẻ',
    type: LinkResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Link khách đã hết hạn sau 24h',
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy link',
  })
  async getGuestLinkInfo(
    @Param('uuid') uuid: string,
    @Req() request: Request,
  ): Promise<LinkResponseDto> {
    return this.linksService.getPublicLink(
      'guess',
      uuid,
      undefined,
      request.headers['x-analytics-visitor-id'] as string | undefined,
      resolveFrontendBaseUrl(request),
    );
  }

  /**
   * Tải file từ link chia sẻ của khách
   */
  @Get('files/:uuid/download')
  @ApiOperation({
    summary: 'Tải file từ link khách theo format guess/files/<uuid>/download',
    description: 'Tải file stream trực tiếp. Tự động kiểm tra thời hạn 24h của khách.',
  })
  @ApiParam({
    name: 'uuid',
    type: String,
    description: 'Chỉ điền mã UUID (Ví dụ: 4536b335-2db8-4817-9f05-4ce5e4fcabb8). Hệ thống cũng tự xử lý nếu bạn dán cả đường dẫn.',
    example: '4536b335-2db8-4817-9f05-4ce5e4fcabb8',
  })
  @ApiResponse({
    status: 200,
    description: 'Stream file tải về',
  })
  @ApiResponse({
    status: 403,
    description: 'Link khách đã hết hạn sau 24h và đã bị xóa khỏi hệ thống',
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy file',
  })
  async downloadGuestFile(
    @Param('uuid') uuid: string,
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const downloadData = await this.linksService.downloadLink(
      'guess',
      uuid,
      undefined,
      undefined,
      request.headers['x-analytics-visitor-id'] as string | undefined,
    );

    res.set({
      'Content-Type': downloadData.mimeType || 'application/octet-stream',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(downloadData.originalName)}`,
      'Content-Length': downloadData.sizeBytes.toString(),
      'X-Content-Type-Options': 'nosniff',
    });

    const fileStream = fs.createReadStream(downloadData.filePath);
    return new StreamableFile(fileStream);
  }
}

