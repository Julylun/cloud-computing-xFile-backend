import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty } from 'class-validator';
import { TeamRole } from '../../generated/prisma/enums.js';

export class UpdateMemberRoleDto {
  @ApiProperty({
    enum: [TeamRole.admin, TeamRole.member],
    example: TeamRole.admin,
    description: 'Vai trò mới của thành viên (admin hoặc member)',
  })
  @IsNotEmpty({ message: 'role không được để trống' })
  @IsEnum(TeamRole, { message: 'role phải là admin hoặc member' })
  role!: TeamRole;
}
