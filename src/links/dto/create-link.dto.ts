import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';
import { LinkAccessMode } from '../../generated/prisma/enums.js';

export class CreateLinkDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: 'File dữ liệu cần upload (dung lượng tối đa 500MB)',
  })
  file?: any;

  @ApiPropertyOptional({
    description: 'Tiêu đề cho link chia sẻ (mặc định lấy theo tên file)',
    example: 'Tài liệu đồ án tốt nghiệp 2026',
    maxLength: 255,
  })
  @IsOptional()
  @IsString({ message: 'Tiêu đề phải là chuỗi ký tự' })
  @Length(1, 255, { message: 'Tiêu đề dài tối đa 255 ký tự' })
  title?: string;

  @ApiPropertyOptional({
    description: 'Chế độ truy cập của link (public hoặc private)',
    enum: LinkAccessMode,
    default: LinkAccessMode.public,
    example: LinkAccessMode.public,
  })
  @IsOptional()
  @IsEnum(LinkAccessMode, {
    message: 'Chế độ truy cập phải là public, private hoặc password',
  })
  access_mode?: LinkAccessMode = LinkAccessMode.public;

  @ApiPropertyOptional({
    description: 'Slug tùy chỉnh cho đường dẫn link (từ 4 đến 32 ký tự alphanumeric)',
    example: 'my-custom-doc-2026',
  })
  @IsOptional()
  @IsString()
  @Length(4, 32, { message: 'Slug tùy chỉnh phải từ 4 đến 32 ký tự' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'Slug chỉ được chứa chữ cái, chữ số, dấu gạch ngang (-) và gạch dưới (_)',
  })
  custom_slug?: string;

  @ApiPropertyOptional({
    description: 'Mật khẩu bảo vệ link (nếu access_mode là password)',
    example: 'SecretPass123',
  })
  @IsOptional()
  @IsString()
  password?: string;
}
