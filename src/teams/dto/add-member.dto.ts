import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional } from 'class-validator';
import { TeamRole } from '../../generated/prisma/enums.js';

export class AddMemberDto {
  @ApiProperty({
    example: 'member@example.com',
    description: 'Email của người dùng cần thêm vào team',
  })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email: string;

  @ApiPropertyOptional({
    enum: TeamRole,
    default: TeamRole.member,
    description:
      'Vai trò của thành viên (mặc định member, không được phép gán owner qua API này)',
  })
  @IsOptional()
  @IsEnum(TeamRole, { message: 'role phải là admin hoặc member' })
  role?: TeamRole;
}
