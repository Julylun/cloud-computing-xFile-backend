import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'demo@example.com', description: 'Email đăng ký' })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email!: string;

  @ApiProperty({
    example: 'demo_user',
    description: 'Username gồm chữ, số và dấu gạch dưới',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  @Matches(/^[a-zA-Z0-9_]+$/, {
    message: 'Username chỉ gồm chữ, số và dấu _',
  })
  username!: string;

  @ApiProperty({
    example: '12345678',
    description: 'Mật khẩu tối thiểu 8 ký tự',
  })
  @IsString()
  @MinLength(8, { message: 'Mật khẩu tối thiệu 8 kí tự' })
  password!: string;

  @ApiProperty({ example: 'Nguyễn Văn Demo', description: 'Tên hiển thị' })
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  display_name!: string;
}
