import { ApiProperty } from '@nestjs/swagger';

export class GuestFileDetailDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'tai_lieu_mau.pdf' })
  original_name: string;

  @ApiProperty({ example: '1048576' })
  size_bytes: string;

  @ApiProperty({ example: 'application/pdf' })
  mime_type: string;

  @ApiProperty({ example: '2026-10-28T22:37:31.000Z' })
  created_at: Date;
}

export class GuestLinkResponseDto {
  @ApiProperty({ example: 'Upload file thành công! Bạn có thể copy link chia sẻ dưới đây.' })
  message: string;

  @ApiProperty({ example: '/guess/files/e4b1c7a2-9b21-4f76-8f3b-6f8e71b2d3e4' })
  share_path: string;

  @ApiProperty({
    example: 'https://xfile.julylun.io.vn/g/e4b1c7a2-9b21-4f76-8f3b-6f8e71b2d3e4?path=%2Fguess%2Ffiles%2Fe4b1c7a2-9b21-4f76-8f3b-6f8e71b2d3e4',
  })
  share_url: string;

  @ApiProperty({ example: 'guess/files/e4b1c7a2-9b21-4f76-8f3b-6f8e71b2d3e4' })
  slug: string;

  @ApiProperty({ example: '2026-10-29T22:37:31.000Z', description: 'Thời điểm hết hạn (24 giờ sau khi upload)' })
  expires_at: Date;

  @ApiProperty({ example: '24 hours' })
  expires_in: string;

  @ApiProperty({ example: '50MB' })
  max_file_size: string;

  @ApiProperty({ type: GuestFileDetailDto })
  file: GuestFileDetailDto;
}

