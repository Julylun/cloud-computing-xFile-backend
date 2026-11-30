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
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { VerifyResetOtpDto } from './dto/verify-reset-otp.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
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

	@Post('forgot-password')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({
		summary: 'Yêu cầu đặt lại mật khẩu (Quên mật khẩu - A2)',
		description:
			'Người dùng nhập email. Hệ thống kiểm tra tài khoản, sinh mã OTP 6 chữ số và gửi qua email (đồng thời in [DEV OTP] trong terminal nếu đang dev). Đồng thời lưu email vào cookie reset_email trong 15 phút.',
	})
	@ApiResponse({
		status: 200,
		description: 'Đã gửi mã OTP đặt lại mật khẩu thành công',
	})
	@ApiResponse({
		status: 400,
		description: 'Dữ liệu không hợp lệ',
	})
	@ApiResponse({
		status: 404,
		description: 'Không tìm thấy tài khoản với email này',
	})
	@ApiResponse({
		status: 403,
		description: 'Tài khoản đã bị khóa',
	})
	async forgotPassword(
		@Body() dto: ForgotPasswordDto,
		@Res({ passthrough: true }) response: Response,
	) {
		const result = await this.authService.forgotPassword(dto.email);

		response.cookie('reset_email', result.email, {
			httpOnly: true,
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production',
			maxAge: 15 * 60 * 1000,
			path: '/',
		});

		return result;
	}

	@Post('verify-reset-otp')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({
		summary: 'Kiểm tra mã OTP quên mật khẩu',
		description:
			'Xác minh mã OTP trước khi cho phép người dùng nhập mật khẩu mới. Hỗ trợ lấy email tự động từ cookie reset_email hoặc truyền trực tiếp trong body.',
	})
	@ApiResponse({
		status: 200,
		description: 'Mã OTP hợp lệ',
	})
	@ApiResponse({
		status: 400,
		description: 'Mã OTP không đúng hoặc đã hết hạn',
	})
	async verifyResetOtp(
		@Req() request: Request,
		@Cookies('reset_email') cookieEmail: string | undefined,
		@Body() dto: VerifyResetOtpDto,
	) {
		let email = cookieEmail ?? dto.email;

		if (!email && request.headers?.cookie) {
			const match = request.headers.cookie.match(/reset_email=([^;]+)/);
			if (match) {
				email = decodeURIComponent(match[1]);
			}
		}

		if (!email) {
			throw new BadRequestException(
				'Thiếu thông tin email để xác thực OTP. Vui lòng truyền email hoặc yêu cầu mã OTP mới.',
			);
		}

		return this.authService.verifyResetOtp(email, dto.otp);
	}

	@Post('reset-password')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({
		summary: 'Đặt lại mật khẩu mới',
		description:
			'Nhập email (hoặc dùng cookie reset_email), mã OTP hợp lệ và mật khẩu mới để đổi mật khẩu. Nếu xác thực thành công, mật khẩu mới được cập nhật, mã OTP được đánh dấu đã dùng và toàn bộ phiên đăng nhập cũ bị thu hồi.',
	})
	@ApiResponse({
		status: 200,
		description: 'Đặt lại mật khẩu thành công',
	})
	@ApiResponse({
		status: 400,
		description: 'Mã OTP không đúng, hết hạn hoặc mật khẩu xác nhận không khớp',
	})
	async resetPassword(
		@Req() request: Request,
		@Cookies('reset_email') cookieEmail: string | undefined,
		@Body() dto: ResetPasswordDto,
		@Res({ passthrough: true }) response: Response,
	) {
		let email = cookieEmail ?? dto.email;

		if (!email && request.headers?.cookie) {
			const match = request.headers.cookie.match(/reset_email=([^;]+)/);
			if (match) {
				email = decodeURIComponent(match[1]);
			}
		}

		if (!email) {
			throw new BadRequestException(
				'Thiếu thông tin email cần đặt lại mật khẩu. Vui lòng truyền email hoặc yêu cầu mã OTP mới.',
			);
		}

		const result = await this.authService.resetPassword(email, dto);

		response.clearCookie('reset_email', {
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
