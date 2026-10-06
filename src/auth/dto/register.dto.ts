import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
    @IsEmail({}, { message: 'Email không hợp lệ'})
    email!: string;

    @IsString()
    @MinLength(3)
    @MaxLength(30)
    @Matches(/^[a-zA-Z0-9_]+$/, {
        message: 'Username chỉ gồm chữ, số và dấu _'
    })
    username!: string;

    @IsString()
    @MinLength(8, { message: 'Mật khẩu tối thiệu 8 kí tự'})
    password!: string;

    @IsString()
    @MinLength(1)
    @MaxLength(50)
    display_name!: string;
}