import {
  Controller,
  Get,
  Headers,
  Param,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import * as fs from 'node:fs';
import { type AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard.js';
import { resolveFrontendBaseUrl } from '../common/share-url.util.js';
import { LinkResponseDto } from './dto/link-response.dto.js';
import { LinksService } from './links.service.js';

@ApiTags('User Shared Files')
@Controller(':userId/files')
export class UserFilesController {
  constructor(private readonly linksService: LinksService) {}

  @Get(':slug')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Xem metadata link chia sẻ trực tiếp theo format /<userId>/files/<slug>',
    description: 'Truy cập trực tiếp thông tin link chia sẻ dạng /<userId>/files/<slug>.',
  })
  @ApiParam({ name: 'userId', type: String, description: 'ID người dùng sở hữu link' })
  @ApiParam({ name: 'slug', type: String, description: 'Slug tùy chỉnh của link' })
  @ApiResponse({
    status: 200,
    description: 'Thông tin link chia sẻ',
    type: LinkResponseDto,
  })
  async getPublicLink(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Param('slug') slug: string,
  ): Promise<LinkResponseDto> {
    return this.linksService.getPublicLink(
      userId,
      slug,
      req.user,
      req.headers['x-analytics-visitor-id'] as string | undefined,
      resolveFrontendBaseUrl(req),
    );
  }

  @Get(':slug/download')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Tải file trực tiếp theo format /<userId>/files/<slug>/download',
    description: 'Stream tải file về máy tính trực tiếp qua đường dẫn /<userId>/files/<slug>/download.',
  })
  @ApiParam({ name: 'userId', type: String, description: 'ID người dùng sở hữu link' })
  @ApiParam({ name: 'slug', type: String, description: 'Slug tùy chỉnh của link' })
  @ApiQuery({ name: 'password', required: false, description: 'Mật khẩu nếu link yêu cầu password' })
  @ApiHeader({ name: 'x-link-password', required: false, description: 'Mật khẩu nếu link yêu cầu password (qua header)' })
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
      req.headers['x-analytics-visitor-id'] as string | undefined,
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
