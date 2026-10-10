import { IsEmail, IsEnum, IsInt, IsString } from 'class-validator';
import { UserStatus } from '../../generated/prisma/enums.js';

export class RegisterResponseDto {
  @IsInt()
  id!: number;

  @IsEmail()
  email!: string;

  @IsString()
  username!: string;

  @IsString()
  display_name!: string;

  /// Tài khoản mới luôn ở trạng thái 'pending' cho tới khi verify OTP
  @IsEnum(UserStatus)
  status!: UserStatus;
}
