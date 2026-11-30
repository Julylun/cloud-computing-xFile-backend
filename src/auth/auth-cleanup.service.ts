import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AuthService } from './auth.service.js';

/**
 * Tự động quét và xóa các mã OTP quên mật khẩu đã hết hạn (> 15 phút) khỏi database.
 */
@Injectable()
export class AuthCleanupService {
  private readonly logger = new Logger(AuthCleanupService.name);

  constructor(private readonly authService: AuthService) {}

  /**
   * Chạy vào giây thứ 0 của mỗi phút ("0 * * * * *") để dọn dẹp các mã OTP quá 15 phút.
   */
  @Cron('0 * * * * *', {
    name: 'otp-cleanup',
    waitForCompletion: true,
  })
  async handleCleanup(): Promise<void> {
    const deletedCount = await this.authService.cleanupExpiredOtps();

    if (deletedCount > 0) {
      this.logger.log(
        `[AuthCleanup] Đã xóa ${deletedCount} mã OTP đặt lại mật khẩu đã hết hạn (> 15 phút) khỏi database`,
      );
    }
  }
}
