import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Bộ lọc cho GET /teams.
 *
 * Hai điều kiện độc lập và có quan hệ OR:
 * - team_name: tên team chứa từ khóa.
 * - username: username của một thành viên chứa từ khóa.
 */
export class SearchTeamsDto {
  @ApiPropertyOptional({
    example: 'Nhóm đồ án',
    description: 'Tìm theo tên team (không phân biệt hoa thường).',
  })
  @IsOptional()
  @IsString({ message: 'team_name phải là chuỗi ký tự' })
  @MaxLength(255, { message: 'team_name dài tối đa 255 ký tự' })
  team_name?: string;

  @ApiPropertyOptional({
    example: 'nhuanld17',
    description:
      'Tìm team có ít nhất một thành viên với username chứa từ khóa (không phân biệt hoa thường).',
  })
  @IsOptional()
  @IsString({ message: 'username phải là chuỗi ký tự' })
  @MaxLength(255, { message: 'username dài tối đa 255 ký tự' })
  username?: string;
}
