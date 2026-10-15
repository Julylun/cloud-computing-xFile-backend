import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({
    example: 'MatKhauCu123!',
    description: 'Mật khẩu hiện tại của tài khoản',
  })
  @IsString({ message: 'Mật khẩu hiện tại phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'Mật khẩu hiện tại không được để trống' })
  current_password!: string;

  @ApiProperty({
    example: 'MatKhauMoi456!',
    description: 'Mật khẩu mới (tối thiểu 6 ký tự)',
  })
  @IsString({ message: 'Mật khẩu mới phải là chuỗi ký tự' })
  @MinLength(6, { message: 'Mật khẩu mới phải có ít nhất 6 ký tự' })
  @MaxLength(100, { message: 'Mật khẩu mới không được vượt quá 100 ký tự' })
  new_password!: string;

  @ApiProperty({
    example: 'MatKhauMoi456!',
    description: 'Xác nhận lại mật khẩu mới (tùy chọn)',
    required: false,
  })
  @IsOptional()
  @IsString({ message: 'Xác nhận mật khẩu phải là chuỗi ký tự' })
  confirm_password?: string;
}
