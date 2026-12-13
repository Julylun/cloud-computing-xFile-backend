import { ApiProperty } from '@nestjs/swagger';
import { ExpiryMode, LinkAccessMode, LinkStatus } from '../../generated/prisma/enums.js';

export class TeamLinkFileDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Bao-cao-do-an.pdf' })
  original_name: string;

  @ApiProperty({ example: '1048576' })
  size_bytes: string;

  @ApiProperty({ example: 'application/pdf' })
  mime_type: string;
}

export class TeamLinkUploaderDto {
  @ApiProperty({ example: 2 })
  id: number;

  @ApiProperty({ example: 'uploader' })
  username: string;

  @ApiProperty({ example: 'Nguyễn Văn B' })
  display_name: string;

  @ApiProperty({ example: 'uploader@example.com' })
  email: string;
}

export class TeamLinkResponseDto {
  @ApiProperty({ example: 10 })
  id: number;

  @ApiProperty({ example: 'tai-lieu-nhom-a' })
  slug: string;

  @ApiProperty({ enum: LinkAccessMode, example: LinkAccessMode.private })
  access_mode: LinkAccessMode;

  @ApiProperty({ enum: ExpiryMode, example: ExpiryMode.time })
  expiry_mode: ExpiryMode;

  @ApiProperty({ example: '2026-12-31T23:59:59.000Z', nullable: true })
  expires_at: Date | null;

  @ApiProperty({ enum: LinkStatus, example: LinkStatus.active })
  status: LinkStatus;

  @ApiProperty({ example: 15 })
  download_count: number;

  @ApiProperty({ example: 'https://xfile.julylun.io.vn/g/10?path=%2F2%2Ffiles%2Ftai-lieu-nhom-a' })
  full_url: string;

  @ApiProperty({ type: TeamLinkFileDto })
  file: TeamLinkFileDto;

  @ApiProperty({ type: TeamLinkUploaderDto })
  uploader: TeamLinkUploaderDto;

  @ApiProperty({ example: '2026-11-16T20:00:00.000Z' })
  shared_at: Date;
}
