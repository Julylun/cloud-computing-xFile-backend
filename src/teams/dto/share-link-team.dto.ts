import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsInt, IsNotEmpty, IsOptional, Min } from 'class-validator';

export class ShareLinkTeamDto {
  @ApiProperty({
    example: 10,
    description: 'ID của link cần chia sẻ vào team',
  })
  @IsNotEmpty({ message: 'link_id không được để trống' })
  @IsInt({ message: 'link_id phải là số nguyên' })
  @Min(1, { message: 'link_id phải lớn hơn 0' })
  link_id!: number;

  @ApiPropertyOptional({
    example: '2026-12-31T23:59:59.000Z',
    description: 'Thời điểm hết hạn của link khi chia sẻ cho team (tùy chọn - D5)',
  })
  @IsOptional()
  @IsDateString({}, { message: 'expires_at phải là định dạng ISO 8601 hợp lệ' })
  expires_at?: string;
}
