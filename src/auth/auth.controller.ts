import {
	BadRequestException,
	Body,
	Controller,
	Cookies,
	Get,
	HttpCode,
	HttpStatus,
	Post,
	Req,
	Res,
	UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { VerifyOtpDto } from './dto/verify-otp.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { type AuthenticatedRequest, JwtAuthGuard } from './jwt-auth.guard.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
	constructor(private authService: AuthService) { }

	@Post('register')
	@HttpCode(HttpStatus.CREATED)
	@ApiOperation({
		summary: 'Đăng ký tài khoản',
		description:
			'Tạo tài khoản ở trạng thái pending, gửi mã OTP qua email (in ra terminal [DEV OTP]) và lưu email vào cookie xác thực trong 15 phút.',
	})
	@ApiResponse({ status: 201, description: 'Đăng ký và gửi OTP thành công' })
	@ApiResponse({ status: 400, description: 'Dữ liệu đăng ký không hợp lệ' })
	@ApiResponse({
		status: 409,
		description: 'Email hoặc username đã được sử dụng',
	})
	async register(
		@Body() dto: RegisterDto,
		@Res({ passthrough: true }) response: Response,
	) {
		// đăng kí user để nhận về entity user
		const user = await this.authService.register(dto);

		// tạo cookie verify_email với value là email của user đăng kí
		response.cookie('verify_email', user.email, {
			httpOnly: true,
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production',
			maxAge: 15 * 60 * 1000,
			path: '/',
		});

		return user;
	}

	@Post('verify-otp')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({
		summary: 'Xác thực OTP',
		description:
			'Lấy email từ cookie verify_email (hoặc truyền trong body), kiểm tra OTP còn hạn và kích hoạt tài khoản nếu mã hợp lệ.',
	})
	@ApiResponse({
		status: 200,
		description: 'Xác thực OTP và kích hoạt tài khoản thành công',
	})
	@ApiResponse({
		status: 400,
		description: 'Cookie xác thực bị thiếu hoặc OTP không đúng, đã hết hạn',
	})
	async verifyOtp(
		@Req() request: Request,
		@Cookies('verify_email') cookieEmail: string | undefined,
		@Body() dto: VerifyOtpDto,
		@Res({ passthrough: true }) response: Response,
	) {
		let email = cookieEmail ?? dto.email;

		// Fallback kiểm tra raw header cookie
		if (!email && request.headers?.cookie) {
			const match = request.headers.cookie.match(/verify_email=([^;]+)/);
			if (match) {
				email = decodeURIComponent(match[1]);
			}
		}

		// nếu email không có -> hết phiên đăng ký hoặc thiếu thông tin
		if (!email) {
			throw new BadRequestException(
				'Phiên xác thực đã hết hạn hoặc thiếu email xác thực. Vui lòng truyền email hoặc đăng ký lại.',
			);
		}

		// xác minh otp của user gửi lên
		const result = await this.authService.verifyOtp(email, dto);

		// luôn luôn xóa cookie sau khi xác minh xong
		response.clearCookie('verify_email', {
			httpOnly: true,
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production',
			path: '/',
		});

		return result;
	}

	@Post('login')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({
		summary: 'Đăng nhập',
		description:
			'Kiểm tra email và mật khẩu, sau đó cấp JWT cho tài khoản đã xác thực.',
	})
	@ApiResponse({
		status: 200,
		description: 'Đăng nhập thành công',
	})
	@ApiResponse({
		status: 401,
		description: 'Email hoặc mật khẩu không đúng',
	})
	@ApiResponse({
		status: 403,
		description: 'Tài khoản chưa xác thực hoặc đã bị khóa',
	})
	login(@Body() dto: LoginDto) {
		return this.authService.login(dto);
	}

	@Get('me')
	@UseGuards(JwtAuthGuard)
	@ApiBearerAuth('JWT-auth')
	@ApiOperation({
		summary: 'Lấy thông tin tài khoản hiện tại',
		description:
			'Kiểm tra JWT trong Authorization header và trả về thông tin người dùng đang đăng nhập.',
	})
	@ApiResponse({
		status: 200,
		description: 'Lấy thông tin tài khoản thành công',
	})
	@ApiResponse({
		status: 401,
		description: 'Access token bị thiếu, không hợp lệ hoặc đã hết hạn',
	})
	getMe(@Req() request: AuthenticatedRequest) {
		return request.user;
	}
}
