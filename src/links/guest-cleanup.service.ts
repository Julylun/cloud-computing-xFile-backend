import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { LinksService } from './links.service.js';

/**
 * Tự động dọn dẹp file + link của khách (guest) đã hết hạn 24h.
 *
 * Không có cron này thì file guest chỉ bị xoá kiểu "lazy":
 * chỉ khi có người bấm vào đúng link đã hết hạn thì mới xoá.
 * Nếu không ai bấm lại, file rác sẽ nằm mãi trên server.
 */
@Injectable()
export class GuestCleanupService {
  private readonly logger = new Logger(GuestCleanupService.name);

  constructor(private readonly linksService: LinksService) {}

  /**
   * Chạy vào đầu mỗi giờ.
   *
   * waitForCompletion ngăn cron chạy chồng lên nhau
   * nếu lần dọn dẹp trước vẫn chưa xong.
   */
  @Cron(CronExpression.EVERY_HOUR, {
    name: 'guest-file-cleanup',
    waitForCompletion: true,
  })
  async handleCleanup(): Promise<void> {
    const deletedCount = await this.linksService.cleanupExpiredGuestFiles();

    if (deletedCount > 0) {
      this.logger.log(
        `Đã dọn dẹp ${deletedCount} file/link của khách đã hết hạn`,
      );
    }
  }
}
