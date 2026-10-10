import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString, MinLength } from "class-validator";

export class LoginDto {
    @ApiProperty({
        example: 'demo@example.com',
        description: 'Email tài khoản',
    })
    @IsEmail({}, { message: 'Email không hợp lệ' })
    email!: string;

    @ApiProperty({
        example: '12345678',
        description: 'Mật khẩu tài khoản',
    })
    @IsString()
    @MinLength(1, {
        message: 'Vui lòng nhập mật khẩu',
    })
    password!: string;
}