import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';

export class VerifyResetOtpDto {
  @ApiPropertyOptional({
    example: 'user@example.com',
    description: 'Email cần xác thực (nếu không có cookie xác thực tự động)',
  })
  @IsOptional()
  @IsEmail({}, { message: 'Email không đúng định dạng' })
  email?: string;

  @ApiProperty({
    example: '123456',
    description: 'Mã OTP xác thực đặt lại mật khẩu (6 chữ số)',
  })
  @IsString({ message: 'OTP phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'OTP không được để trống' })
  @Matches(/^[0-9]{6}$/, {
    message: 'OTP phải gồm đúng 6 chữ số',
  })
  otp!: string;
}
