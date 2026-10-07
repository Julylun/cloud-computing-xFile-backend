import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class UpdateTodoDto {
  @ApiPropertyOptional({
    description: 'Tiêu đề công việc mới',
    example: 'Đã hoàn thành học NestJS',
  })
  @IsString()
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({
    description: 'Mô tả chi tiết mới',
    example: 'Hiểu rõ Controller, Service và DTO',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    description: 'Trạng thái hoàn thành',
    example: true,
  })
  @IsBoolean()
  @IsOptional()
  completed?: boolean;
}
