import { IsEmail, IsInt, IsString } from 'class-validator';

export class LoginResponseUserDto {
  @IsInt()
  id!: number;

  @IsEmail()
  email!: string;

  @IsString()
  username!: string;

  @IsString()
  display_name!: string;
}

export class LoginResponseDto {
  @IsString({ message: 'access_token phải là string' })
  access_token!: string;

  user!: LoginResponseUserDto;
}
