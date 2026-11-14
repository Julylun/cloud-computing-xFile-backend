import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { LinksService } from './links.service.js';

/**
 * Tự động dọn dẹp file + link của khách (guest) đã hết hạn.
 *
 * Cron chạy mỗi phút nên file có thể tồn tại tối đa ~24 giờ 1 phút
 * (24 giờ hạn + tối đa 1 phút chờ lần chạy kế tiếp).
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
   * Chạy vào giây thứ 0 của mỗi phút ("0 * * * * *").
   *
   * Biểu thức 6 trường: giây phút giờ ngày-trong-tháng tháng thứ.
   * Dùng 6 trường thay vì 5 trường để cố định đúng giây 0,
   * thay vì phụ thuộc vào thời điểm app khởi động.
   *
   * waitForCompletion ngăn cron chạy chồng lên nhau
   * nếu lần dọn dẹp trước vẫn chưa xong.
   */
  @Cron('0 * * * * *', {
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
