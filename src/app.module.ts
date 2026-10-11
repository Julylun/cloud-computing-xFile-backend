import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthModule } from './health/health.module.js';
import { TodosModule } from './todos/todos.module.js';
import { FilesModule } from './files/files.module.js';

@Module({
  imports: [
    PrismaModule, 
    AuthModule, 
    HealthModule, 
    TodosModule,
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
