import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  Min,
} from 'class-validator';
import { ExpiryMode, LinkAccessMode } from '../../generated/prisma/enums.js';

export class CreateLinkDto {
  @ApiProperty({
    example: 1,
    description: 'ID của file đã được upload trước đó trong hệ thống',
  })
  @IsNotEmpty({ message: 'file_id là bắt buộc. Bạn phải upload file trước khi tạo link.' })
  @IsInt({ message: 'file_id phải là số nguyên' })
  file_id: number;

  @ApiPropertyOptional({
    description: 'Tiêu đề cho link chia sẻ (mặc định lấy theo tên file gốc)',
    example: 'Tài liệu đồ án chia sẻ cho nhóm A',
    maxLength: 255,
  })
  @IsOptional()
  @IsString({ message: 'Tiêu đề phải là chuỗi ký tự' })
  @Length(1, 255, { message: 'Tiêu đề dài tối đa 255 ký tự' })
  title?: string;

  @ApiPropertyOptional({
    description: 'Tên đuôi tùy chỉnh của link (định dạng: <userid>/files/<custom_slug>). Để trống nếu muốn hệ thống tự sinh mã ngẫu nhiên.',
    example: 'tai-lieu-1',
  })
  @IsOptional()
  @IsString()
  @Length(1, 64, { message: 'custom_slug phải từ 1 đến 64 ký tự' })
  @Matches(/^[a-zA-Z0-9_\-]+$/, {
    message: 'custom_slug chỉ được chứa chữ cái, chữ số, dấu gạch ngang (-) và gạch dưới (_)',
  })
  custom_slug?: string;

  @ApiPropertyOptional({
    description: 'Chế độ truy cập của link (public, private hoặc password)',
    enum: LinkAccessMode,
    default: LinkAccessMode.public,
  })
  @IsOptional()
  @IsEnum(LinkAccessMode, {
    message: 'Chế độ truy cập phải là public, private hoặc password',
  })
  access_mode?: LinkAccessMode = LinkAccessMode.public;

  @ApiPropertyOptional({
    description: 'Mật khẩu bảo vệ link (chỉ bắt buộc khi access_mode là password)',
  })
  @IsOptional()
  @IsString()
  password?: string;

  @ApiPropertyOptional({
    description: 'Chế độ hết hạn của link: none (không giới hạn), time (theo thời gian), access_count (theo số lần tải)',
    enum: ExpiryMode,
    default: ExpiryMode.none,
  })
  @IsOptional()
  @IsEnum(ExpiryMode, {
    message: 'Chế độ hết hạn phải là none, time hoặc access_count',
  })
  expiry_mode?: ExpiryMode = ExpiryMode.none;

  @ApiPropertyOptional({
    description: 'Thời điểm link hết hạn (chỉ dùng khi expiry_mode là time)',
  })
  @IsOptional()
  @IsDateString({}, { message: 'expires_at phải là định dạng thời gian ISO 8601 hợp lệ' })
  expires_at?: string;

  @ApiPropertyOptional({
    description: 'Số lần tải tối đa K lần (chỉ dùng khi expiry_mode là access_count)',
  })
  @IsOptional()
  @IsInt({ message: 'max_access_count phải là số nguyên dương' })
  @Min(1, { message: 'max_access_count tối thiểu là 1' })
  max_access_count?: number;

  @ApiPropertyOptional({
    description: 'Danh sách ID các Team được phép truy cập (để trống nếu không dùng)',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true, message: 'Mỗi team_id phải là số nguyên' })
  team_ids?: number[];

  @ApiPropertyOptional({
    description: 'Danh sách email được cấp quyền truy cập (để trống nếu không dùng)',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true, message: 'Mỗi email trong danh sách phải hợp lệ' })
  allowed_emails?: string[];
}
