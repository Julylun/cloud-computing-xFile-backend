import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UserProfileResponseDto } from './dto/user-profile-response.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // ─────────────────────────────────────────────────────────────
  // Xem Profile (GET /users/me hoặc GET /users/profile)
  // ─────────────────────────────────────────────────────────────
  @Get('me')
  @ApiOperation({
    summary: 'Lấy thông tin profile người dùng hiện tại (GET /users/me)',
    description:
      'Lấy thông tin chi tiết của người dùng đang đăng nhập (email, username, display_name, dung lượng lưu trữ đã dùng, trạng thái).',
  })
  @ApiResponse({
    status: 200,
    description: 'Lấy thông tin profile thành công',
    type: UserProfileResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Thiếu token, token không hợp lệ hoặc đã hết hạn',
  })
  getMe(@Req() req: AuthenticatedRequest) {
    return this.usersService.getProfile(req.user.id);
  }

  @Get('profile')
  @ApiOperation({
    summary: 'Lấy thông tin profile (alias: GET /users/profile)',
  })
  @ApiResponse({ status: 200, type: UserProfileResponseDto })
  getProfile(@Req() req: AuthenticatedRequest) {
    return this.usersService.getProfile(req.user.id);
  }

  // ─────────────────────────────────────────────────────────────
  // A3 — Đổi tên hiển thị (PATCH /users/me hoặc PATCH /users/profile)
  // ─────────────────────────────────────────────────────────────
  @Patch('me')
  @ApiOperation({
    summary: 'A3 — Đổi tên hiển thị (PATCH /users/me)',
    description:
      'Cập nhật tên hiển thị (display_name) của tài khoản trong cơ sở dữ liệu.',
  })
  @ApiResponse({
    status: 200,
    description: 'Cập nhật tên hiển thị thành công',
    type: UserProfileResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Dữ liệu không hợp lệ (tên trống hoặc quá dài/quá ngắn)',
  })
  @ApiResponse({
    status: 401,
    description: 'Thiếu token hoặc token không hợp lệ',
  })
  updateMe(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(req.user.id, dto);
  }

  @Patch('profile')
  @ApiOperation({
    summary: 'A3 — Đổi tên hiển thị (alias: PATCH /users/profile)',
  })
  @ApiResponse({ status: 200, type: UserProfileResponseDto })
  updateProfile(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(req.user.id, dto);
  }

  // ─────────────────────────────────────────────────────────────
  // A4 — Đổi mật khẩu (PATCH /users/me/password hoặc POST /users/change-password)
  // ─────────────────────────────────────────────────────────────
  @Patch('me/password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'A4 — Đổi mật khẩu (PATCH /users/me/password)',
    description:
      'Kiểm tra mật khẩu cũ, mã hóa mật khẩu mới và thu hồi toàn bộ phiên đăng nhập cũ trong bảng auth_tokens.',
  })
  @ApiResponse({
    status: 200,
    description: 'Đổi mật khẩu thành công. Các phiên đăng nhập cũ đã được thu hồi.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Mật khẩu cũ không đúng, mật khẩu mới trùng mật khẩu cũ hoặc mật khẩu xác nhận không khớp',
  })
  @ApiResponse({
    status: 401,
    description: 'Thiếu token hoặc token không hợp lệ',
  })
  changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(req.user.id, dto);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'A4 — Đổi mật khẩu (alias: POST /users/change-password)',
  })
  @ApiResponse({ status: 200, description: 'Đổi mật khẩu thành công' })
  changePasswordAlias(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(req.user.id, dto);
  }
}
