import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LinkAccessMode, LinkStatus } from '../../generated/prisma/enums.js';

export class LinkFileResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'bao_cao_tai_chinh.pdf' })
  original_name: string;

  @ApiProperty({ example: '1048576', description: 'Kích thước file tính bằng byte (dưới dạng chuỗi)' })
  size_bytes: string;

  @ApiProperty({ example: 'application/pdf' })
  mime_type: string;

  @ApiProperty({ example: '2026-10-15T08:00:00.000Z' })
  created_at: Date;
}

export class LinkResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'k7X9pQw2' })
  slug: string;

  @ApiPropertyOptional({ example: 'Tài liệu đồ án tốt nghiệp 2026' })
  title: string | null;

  @ApiProperty({ enum: LinkAccessMode, example: LinkAccessMode.public })
  access_mode: LinkAccessMode;

  @ApiProperty({ enum: LinkStatus, example: LinkStatus.active })
  status: LinkStatus;

  @ApiProperty({ example: '/links/k7X9pQw2', description: 'Đường dẫn chia sẻ link' })
  share_path: string;

  @ApiProperty({ type: LinkFileResponseDto })
  file: LinkFileResponseDto;

  @ApiProperty({ example: 0 })
  access_count: number;

  @ApiProperty({ example: 0 })
  download_count: number;

  @ApiProperty({ example: '2026-10-15T08:00:00.000Z' })
  created_at: Date;
}
