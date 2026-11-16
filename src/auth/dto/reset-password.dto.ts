import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiPropertyOptional({
    example: 'user@example.com',
    description: 'Email cần đặt lại mật khẩu (nếu không có cookie xác thực tự động)',
  })
  @IsOptional()
  @IsEmail({}, { message: 'Email không đúng định dạng' })
  email?: string;

  @ApiProperty({
    example: '123456',
    description: 'Mã OTP 6 chữ số nhận được qua email',
  })
  @IsString({ message: 'OTP phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'OTP không được để trống' })
  @Matches(/^[0-9]{6}$/, {
    message: 'OTP phải gồm đúng 6 chữ số',
  })
  otp!: string;

  @ApiProperty({
    example: 'MatKhauMoi123!',
    description: 'Mật khẩu mới (tối thiểu 6 ký tự)',
  })
  @IsString({ message: 'Mật khẩu mới phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'Mật khẩu mới không được để trống' })
  @MinLength(6, { message: 'Mật khẩu mới phải có ít nhất 6 ký tự' })
  @MaxLength(100, { message: 'Mật khẩu mới không được vượt quá 100 ký tự' })
  new_password!: string;

  @ApiPropertyOptional({
    example: 'MatKhauMoi123!',
    description: 'Xác nhận lại mật khẩu mới',
  })
  @IsOptional()
  @IsString({ message: 'Xác nhận mật khẩu phải là chuỗi ký tự' })
  confirm_password?: string;
}
