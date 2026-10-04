import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { HealthModule } from './health/health.module.js';
import { TodosModule } from './todos/todos.module.js';

@Module({
  imports: [HealthModule, TodosModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
