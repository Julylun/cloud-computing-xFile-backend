import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { GuestController } from './guest.controller.js';
import { LinksController } from './links.controller.js';
import { LinksService } from './links.service.js';
import { UserFilesController } from './user-files.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [LinksController, GuestController, UserFilesController],
  providers: [LinksService],
  exports: [LinksService],
})
export class LinksModule {}
