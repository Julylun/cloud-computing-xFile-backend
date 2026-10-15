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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { diskStorage } from 'multer';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { CreateLinkDto } from './dto/create-link.dto.js';
import { LinkResponseDto } from './dto/link-response.dto.js';
import { LinksService } from './links.service.js';

// Đảm bảo thư mục temp luôn sẵn sàng cho Multer diskStorage
const baseUploadDir = path.resolve(
  process.env.UPLOAD_DIR ?? path.join(process.cwd(), 'uploads'),
);
const tempDir = path.join(baseUploadDir, 'temp');
if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir, { recursive: true });
}

@ApiTags('Links')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('links')
export class LinksController {
  constructor(private readonly linksService: LinksService) {}

  /**
   * B1 — Tạo link chia sẻ (Public, Private) kèm upload file tối đa 500MB
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'B1 — Tạo link chia sẻ (Public / Private) tối đa 500MB',
    description:
      'Người dùng đã đăng nhập upload file (tối đa 500MB) và tạo link chia sẻ với quyền Public hoặc Private.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    type: CreateLinkDto,
  })
  @ApiResponse({
    status: 201,
    description: 'Tạo link và upload file thành công',
    type: LinkResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'File bị thiếu hoặc dữ liệu không hợp lệ',
  })
  @ApiResponse({
    status: 401,
    description: 'Chưa đăng nhập hoặc token không hợp lệ',
  })
  @ApiResponse({
    status: 413,
    description: 'Dung lượng file vượt quá giới hạn 500MB',
  })
  @UseInterceptors(
    FileInterceptor('file', {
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
        fileSize: 500 * 1024 * 1024, // 500MB
      },
    }),
  )
  async createLink(
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateLinkDto,
  ): Promise<LinkResponseDto> {
    return this.linksService.createLink(req.user.id, file, dto);
  }

  /**
   * Lấy danh sách link của người dùng hiện tại
   */
  @Get()
  @ApiOperation({
    summary: 'Danh sách link của tôi',
    description: 'Lấy tất cả các link chia sẻ do người dùng hiện tại tạo ra.',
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
   * Chi tiết link của người dùng (theo ID hoặc theo Slug)
   */
  @Get(':idOrSlug')
  @ApiOperation({
    summary: 'Chi tiết link của tôi',
    description: 'Lấy thông tin chi tiết một link theo ID (số) hoặc theo Slug (chuỗi) thuộc sở hữu của người dùng.',
  })
  @ApiParam({ name: 'idOrSlug', type: String, description: 'ID (số) hoặc Slug (chuỗi) của link' })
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
    @Param('idOrSlug') idOrSlug: string,
  ): Promise<LinkResponseDto> {
    return this.linksService.getLinkDetail(req.user.id, idOrSlug);
  }

  /**
   * C2 — Xóa link của người dùng (theo ID hoặc theo Slug)
   */
  @Delete(':idOrSlug')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'C2 — Xóa link (theo ID hoặc Slug)',
    description:
      'Đánh dấu xóa link (theo ID hoặc Slug). Tự động dọn dẹp file vật lý trên đĩa và giảm dung lượng tài khoản nếu file không còn link nào khác sử dụng.',
  })
  @ApiParam({ name: 'idOrSlug', type: String, description: 'ID (số) hoặc Slug (chuỗi) của link cần xóa' })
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
    @Param('idOrSlug') idOrSlug: string,
  ): Promise<{ message: string }> {
    return this.linksService.deleteLink(req.user.id, idOrSlug);
  }
}
