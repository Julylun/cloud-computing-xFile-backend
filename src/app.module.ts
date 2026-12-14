import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthModule } from './health/health.module.js';
import { TodosModule } from './todos/todos.module.js';
import { UsersModule } from './users/users.module.js';
import { StorageModule } from './storage/storage.module.js';
import { LinksModule } from './links/links.module.js';
import { FilesModule } from './files/files.module.js';
import { MailModule } from './mail/mail.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { TeamsModule } from './teams/teams.module.js';

@Module({
  imports: [
    /**
     * Khởi tạo scheduler của NestJS.
     *
     * forRoot() chỉ được gọi một lần trong toàn bộ ứng dụng.
     */
    ScheduleModule.forRoot(),

    PrismaModule,
    MailModule,
    StorageModule,
    AuthModule,
    NotificationsModule,
    HealthModule,
    TodosModule,
    UsersModule,
    LinksModule,
    FilesModule,
    TeamsModule,
  ],
  controllers: [
    AppController
  ],
  providers: [
    AppService
  ],
})
export class AppModule {}
