import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UserProfileResponseDto } from './dto/user-profile-response.dto.js';

const SALT_ROUND = 10;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lấy thông tin profile người dùng hiện tại
   */
  async getProfile(userId: number): Promise<UserProfileResponseDto> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        deleted_at: null,
      },
      select: {
        id: true,
        email: true,
        username: true,
        display_name: true,
        storage_used_bytes: true,
        status: true,
        created_at: true,
        updated_at: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    return {
      ...user,
      storage_used_bytes: user.storage_used_bytes.toString(),
    };
  }

  /**
   * Cập nhật thông tin profile (đổi display_name)
   */
  async updateProfile(
    userId: number,
    dto: UpdateProfileDto,
  ): Promise<UserProfileResponseDto> {
    const user = await this.prisma.user.update({
      where: {
        id: userId,
      },
      data: {
        display_name: dto.display_name.trim(),
      },
      select: {
        id: true,
        email: true,
        username: true,
        display_name: true,
        storage_used_bytes: true,
        status: true,
        created_at: true,
        updated_at: true,
      },
    });

    return {
      ...user,
      storage_used_bytes: user.storage_used_bytes.toString(),
    };
  }

  /**
   * Đổi mật khẩu tài khoản
   */
  async changePassword(
    userId: number,
    dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        password_hash: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    const isOldPasswordValid = await bcrypt.compare(
      dto.current_password,
      user.password_hash,
    );

    if (!isOldPasswordValid) {
      throw new BadRequestException('Mật khẩu hiện tại không chính xác');
    }

    if (dto.current_password === dto.new_password) {
      throw new BadRequestException(
        'Mật khẩu mới không được trùng với mật khẩu hiện tại',
      );
    }

    if (dto.confirm_password && dto.new_password !== dto.confirm_password) {
      throw new BadRequestException(
        'Mật khẩu xác nhận không trùng khớp với mật khẩu mới',
      );
    }

    const newPasswordHash = await bcrypt.hash(dto.new_password, SALT_ROUND);

    // Cập nhật mật khẩu và thu hồi toàn bộ token cũ (A4: auth_tokens revoke hết)
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          password_hash: newPasswordHash,
        },
      }),
      this.prisma.authToken.updateMany({
        where: {
          user_id: userId,
          revoked_at: null,
        },
        data: {
          revoked_at: new Date(),
        },
      }),
    ]);

    return {
      message: 'Đổi mật khẩu thành công. Các phiên đăng nhập cũ đã được thu hồi.',
    };
  }
}
