import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TeamRole } from '../../generated/prisma/enums.js';

export class TeamMemberResponseDto {
  @ApiProperty({ example: 1 })
  user_id: number;

  @ApiProperty({ example: 'member@example.com' })
  email: string;

  @ApiProperty({ example: 'Nguyễn Văn A' })
  display_name: string;

  @ApiProperty({ enum: TeamRole, example: TeamRole.member })
  role: TeamRole;

  @ApiProperty({ example: '2026-11-11T00:00:00.000Z' })
  joined_at: Date;
}

export class TeamPendingInvitationDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 3 })
  user_id: number;

  @ApiProperty({ example: 'invitee@example.com' })
  email: string;

  @ApiProperty({ example: 'Nguyễn Văn B' })
  display_name: string;

  @ApiProperty({ enum: TeamRole, example: TeamRole.member })
  role: TeamRole;

  @ApiProperty({ example: '2026-12-14T05:30:00.000Z' })
  created_at: Date;
}

export class TeamResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Nhóm đồ án A' })
  name: string;

  @ApiProperty({ example: 1, description: 'ID của chủ sở hữu team' })
  owner_id: number;

  @ApiProperty({ type: [TeamMemberResponseDto] })
  members: TeamMemberResponseDto[];

  @ApiPropertyOptional({ type: [TeamPendingInvitationDto] })
  pending_invitations?: TeamPendingInvitationDto[];

  @ApiProperty({ example: '2026-11-11T00:00:00.000Z' })
  created_at: Date;
}
