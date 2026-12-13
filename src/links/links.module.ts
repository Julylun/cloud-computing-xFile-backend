import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MailModule } from '../mail/mail.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { GuestCleanupService } from './guest-cleanup.service.js';
import { GuestController } from './guest.controller.js';
import { LinksController } from './links.controller.js';
import { LinksService } from './links.service.js';
import { UserFilesController } from './user-files.controller.js';

@Module({
  imports: [AuthModule, MailModule, StorageModule],
  controllers: [LinksController, GuestController, UserFilesController],
  providers: [
    LinksService,

    /**
     * Khi Nest khởi tạo provider này,
     * method có @Cron() sẽ được scheduler đăng ký.
     */
    GuestCleanupService,
  ],
  exports: [LinksService],
})
export class LinksModule {}
