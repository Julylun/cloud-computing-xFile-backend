import { ApiProperty } from '@nestjs/swagger';
import { UserStatus } from '../../generated/prisma/enums.js';

export class UserProfileResponseDto {
  @ApiProperty({ example: 1, description: 'ID người dùng' })
  id!: number;

  @ApiProperty({ example: 'user@example.com', description: 'Địa chỉ email' })
  email!: string;

  @ApiProperty({ example: 'nguyenvana', description: 'Tên tài khoản (username)' })
  username!: string;

  @ApiProperty({ example: 'Nguyễn Văn A', description: 'Tên hiển thị' })
  display_name!: string;

  @ApiProperty({ example: '0', description: 'Dung lượng đã sử dụng (bytes)' })
  storage_used_bytes!: string;

  @ApiProperty({ enum: UserStatus, example: 'active', description: 'Trạng thái tài khoản' })
  status!: UserStatus;

  @ApiProperty({ example: '2026-10-11T12:00:00.000Z', description: 'Thời điểm tạo tài khoản' })
  created_at!: Date;

  @ApiProperty({ example: '2026-10-11T12:00:00.000Z', description: 'Thời điểm cập nhật gần nhất' })
  updated_at!: Date;
}
