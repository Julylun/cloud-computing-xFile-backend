import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class DownloadByQrDto {
  @ApiProperty({
    description:
      'Nội dung hoặc URL quét được từ mã QR (ví dụ: http://localhost:3000/21/files/link-test-co-mat-khau hoặc 21/files/link-test-co-mat-khau)',
    example: 'http://localhost:3000/21/files/link-test-co-mat-khau',
  })
  @IsString()
  @IsNotEmpty({ message: 'Nội dung mã QR không được để trống' })
  qr_content: string;

  @ApiProperty({
    description: 'Mật khẩu nếu link được bảo mật bằng mật khẩu',
    required: false,
    example: '123456',
  })
  @IsString()
  @IsOptional()
  password?: string;
}
