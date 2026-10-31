import { Module } from '@nestjs/common';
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

@Module({
  imports: [
    PrismaModule, 
    StorageModule,
    AuthModule, 
    HealthModule, 
    TodosModule,
    UsersModule,
    LinksModule,
    FilesModule,
  ],
  controllers: [
    AppController
  ],
  providers: [
    AppService
  ],
})
export class AppModule {}
