import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { diskStorage } from 'multer';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard.js';
import { CreateLinkDto } from './dto/create-link.dto.js';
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

@ApiTags('Links')
@Controller('links')
export class LinksController {
  constructor(private readonly linksService: LinksService) {}

  /**
   * Tạo link chia sẻ từ một file đã upload trước đó (1 File - N Links)
   */
  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Tạo link chia sẻ cho file đã upload (1 File - N Links)',
    description:
      'Chỉ tạo link cho file đã upload trước đó. Link format: <userId>/files/<custom-link>. Mỗi link có thể cấu hình riêng cho từng nhóm hoặc từng người, giới hạn thời gian hoặc số lần tải (K lần).',
  })
  @ApiBody({
    type: CreateLinkDto,
    examples: {
      basic: {
        summary: '1. Link cơ bản (Tải tự do, không giới hạn)',
        value: {
          file_id: 18,
          custom_slug: 'link-tu-do',
        },
      },
      accessCount: {
        summary: '2. Link giới hạn số lần tải (K lần)',
        value: {
          file_id: 18,
          custom_slug: 'link-3-lan',
          expiry_mode: 'access_count',
          max_access_count: 3,
        },
      },
      timeLimited: {
        summary: '3. Link giới hạn thời gian (Hết hạn vào ngày cụ thể)',
        value: {
          file_id: 18,
          custom_slug: 'link-thoi-han',
          expiry_mode: 'time',
          expires_at: '2026-12-31T23:59:59.000Z',
        },
      },
      passwordProtected: {
        summary: '4. Link bảo vệ bằng mật khẩu',
        value: {
          file_id: 18,
          custom_slug: 'link-mat-khau',
          access_mode: 'password',
          password: 'MatKhauBaoVe123',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Tạo link chia sẻ thành công',
    type: LinkResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Dữ liệu không hợp lệ hoặc thiếu file_id',
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy file hoặc bạn không có quyền tạo link cho file này',
  })
  @ApiResponse({
    status: 409,
    description: 'Slug tùy chỉnh đã tồn tại',
  })
  async createLink(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateLinkDto,
  ): Promise<LinkResponseDto> {
    return this.linksService.createLink(req.user.id, dto);
  }

  /**
   * B2 — Khách (Guest) upload file tối đa 50MB: Tự động cấp link copy dạng guess/files/<uuid> (Hết hạn sau 24h)
   */
  @Post('guest')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'B2 — Upload file cho khách (Guest) tối đa 50MB, tự động cấp link copy (24h)',
    description:
      'Người dùng chưa đăng nhập upload file (tối đa 50MB). Nhận ngay link chia sẻ dạng guess/files/<uuid> để copy, link hết hạn sau 24 giờ.',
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
          description: 'File upload (tối đa 50MB)',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Upload thành công, trả về link chia sẻ cho khách để copy',
    type: GuestLinkResponseDto,
  })
  @ApiResponse({
    status: 413,
    description: 'File vượt quá giới hạn 50MB',
  })
  @UseInterceptors(FileInterceptor('file', guestMulterOptions))
  async uploadGuestLink(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<GuestLinkResponseDto> {
    return this.linksService.createGuestLink(file);
  }

  /**
   * Lấy danh sách toàn bộ link của người dùng hiện tại
   */
  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Danh sách link của tôi',
    description: 'Lấy tất cả các link chia sẻ do người dùng hiện tại đã tạo ra.',
  })
  @ApiResponse({
    status: 200,
    description: 'Lấy danh sách link thành công',
    type: [LinkResponseDto],
  })
  async getMyLinks(@Req() req: AuthenticatedRequest): Promise<LinkResponseDto[]> {
    return this.linksService.getMyLinks(req.user.id);
  }

  /**
   * Xem thông tin link theo định dạng chuẩn: <userId>/files/<slug> hoặc guess/files/<uuid>
   */
  @Get(':userId/files/:slug')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Xem thông tin link theo format <userId>/files/<slug> hoặc guess/files/<uuid>',
    description:
      'Truy cập link theo format <userId>/files/<slug> (người dùng) hoặc guess/files/<uuid> (khách). Kiểm tra link còn hạn và còn lượt tải không.',
  })
  @ApiParam({ name: 'userId', type: String, description: 'ID người dùng hoặc chữ "guess" / "guest"' })
  @ApiParam({ name: 'slug', type: String, description: 'Slug hoặc UUID của link' })
  @ApiResponse({
    status: 200,
    description: 'Thông tin link chia sẻ',
    type: LinkResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Link đã hết hạn (24h đối với khách) hoặc hết số lần tải cho phép',
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy link chia sẻ',
  })
  async getPublicLink(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Param('slug') slug: string,
  ): Promise<LinkResponseDto> {
    return this.linksService.getPublicLink(userId, slug, req.user);
  }

  /**
   * Tải file qua link theo format: <userId>/files/<slug>/download hoặc guess/files/<uuid>/download
   */
  @Get(':userId/files/:slug/download')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Tải file từ link chia sẻ theo format <userId>/files/<slug>/download hoặc guess/files/<uuid>/download',
    description:
      'Tải file trực tiếp qua stream. Tự động kiểm tra quyền nhóm, email người nhận, mật khẩu, thời hạn 24h của khách và số lần tải K lần.',
  })
  @ApiParam({ name: 'userId', type: String, description: 'ID người dùng hoặc "guess" / "guest"' })
  @ApiParam({ name: 'slug', type: String, description: 'Slug hoặc UUID của link' })
  @ApiQuery({
    name: 'password',
    required: false,
    description: 'Mật khẩu nếu link yêu cầu password',
  })
  @ApiHeader({
    name: 'x-link-password',
    required: false,
    description: 'Mật khẩu nếu link yêu cầu password (qua header)',
  })
  @ApiResponse({
    status: 200,
    description: 'Stream file tải về',
  })
  @ApiResponse({
    status: 401,
    description: 'Mật khẩu không đúng hoặc chưa đăng nhập (đối với link bảo mật)',
  })
  @ApiResponse({
    status: 403,
    description: 'Không thuộc nhóm/email được cấp quyền, hoặc link đã hết hạn 24h / hết lượt tải',
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy link chia sẻ hoặc file trên máy chủ',
  })
  async downloadLink(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Param('slug') slug: string,
    @Query('password') queryPassword: string | undefined,
    @Headers('x-link-password') headerPassword: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const password = queryPassword || headerPassword;
    const downloadData = await this.linksService.downloadLink(
      userId,
      slug,
      req.user,
      password,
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

  /**
   * Chi tiết link của tôi theo ID số
   */
  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Chi tiết link theo ID số',
    description: 'Xem chi tiết cài đặt và quyền hạn của một link theo ID.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID số của link' })
  @ApiResponse({
    status: 200,
    description: 'Lấy chi tiết link thành công',
    type: LinkResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy link chia sẻ',
  })
  async getLinkDetail(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<LinkResponseDto> {
    return this.linksService.getMyLinkDetail(req.user.id, id);
  }

  /**
   * Xóa link chia sẻ (Không xóa file vật lý)
   */
  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Xóa link chia sẻ',
    description:
      'Xóa link chia sẻ. Vì mô hình 1 File - N Links nên xóa link sẽ KHÔNG xóa file vật lý của người dùng.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của link cần xóa' })
  @ApiResponse({
    status: 200,
    description: 'Xóa link thành công',
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy link chia sẻ hoặc link đã bị xóa trước đó',
  })
  async deleteLink(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ message: string }> {
    return this.linksService.deleteLink(req.user.id, id);
  }
}
