import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExpiryMode, LinkAccessMode, LinkStatus } from '../../generated/prisma/enums.js';

export class LinkTeamResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Nhóm đồ án A' })
  name: string;
}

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

  @ApiProperty({ example: '1/files/nhom-a', description: 'Format slug: <userid>/files/<custom-link>' })
  slug: string;

  @ApiPropertyOptional({ example: 'Tài liệu đồ án chia sẻ cho nhóm A' })
  title: string | null;

  @ApiProperty({ enum: LinkAccessMode, example: LinkAccessMode.public })
  access_mode: LinkAccessMode;

  @ApiProperty({ enum: LinkStatus, example: LinkStatus.active })
  status: LinkStatus;

  @ApiProperty({ enum: ExpiryMode, example: ExpiryMode.none })
  expiry_mode: ExpiryMode;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  expires_at: Date | null;

  @ApiPropertyOptional({ example: 5, description: 'Số lần tải tối đa K lần' })
  max_access_count: number | null;

  @ApiProperty({ example: '/1/files/nhom-a', description: 'Đường dẫn chia sẻ link (URL-encoded)' })
  share_path: string;

  @ApiPropertyOptional({
    example: 'https://xfile.julylun.io.vn/g/1?path=%2F1%2Ffiles%2Fnhom-a',
    description: 'Link chia sẻ đầy đủ theo tên miền hiện tại (đã URL-encode)',
  })
  share_url?: string;

  @ApiProperty({ example: 0 })
  access_count: number;

  @ApiProperty({ example: 0 })
  download_count: number;

  @ApiProperty({ example: 0, description: 'Số lượt xem link đã ghi nhận' })
  view_count: number;

  @ApiPropertyOptional({ type: [LinkTeamResponseDto], description: 'Danh sách các nhóm được chia sẻ link' })
  teams?: LinkTeamResponseDto[];

  @ApiPropertyOptional({ type: [String], description: 'Danh sách email được cấp phép tải link' })
  allowed_emails?: string[];

  @ApiProperty({ type: LinkFileResponseDto })
  file: LinkFileResponseDto;

  @ApiProperty({ example: '2026-10-15T08:00:00.000Z' })
  created_at: Date;
}
