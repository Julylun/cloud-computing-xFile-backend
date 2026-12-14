import { ApiProperty } from '@nestjs/swagger';

export class TeamQrResponseDto {
  @ApiProperty({ example: 1, description: 'ID của team' })
  team_id: number;

  @ApiProperty({ example: 10, description: 'ID của link' })
  link_id: number;

  @ApiProperty({ example: 'tai-lieu-nhom-a', description: 'Slug của link' })
  slug: string;

  @ApiProperty({
    example: 'https://xfile.julylun.io.vn/g/10?path=%2F2%2Ffiles%2Ftai-lieu-nhom-a',
    description: 'Đường dẫn chia sẻ của file (theo tên miền production, đã URL-encode)',
  })
  share_url: string;

  @ApiProperty({
    example: 'https://xfile.julylun.io.vn/api/backend/2/files/tai-lieu-nhom-a/download',
    description: 'Đường dẫn tải trực tiếp file về máy (đã URL-encode)',
  })
  download_url: string;

  @ApiProperty({
    example: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...',
    description: 'Mã QR dạng Data URL base64 image để hiển thị trực tiếp trên trình duyệt',
  })
  qr_code: string;

  @ApiProperty({
    example: '2026-12-31T23:59:59.000Z',
    nullable: true,
    description: 'Thời điểm hết hạn của link',
  })
  expires_at: Date | null;
}
