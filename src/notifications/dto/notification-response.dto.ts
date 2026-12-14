import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  NotificationType,
  TeamInvitationStatus,
  TeamRole,
} from '../../generated/prisma/enums.js';

export class NotificationInvitationDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 2 })
  team_id: number;

  @ApiProperty({ example: 'Design Team' })
  team_name: string;

  @ApiProperty({ enum: TeamRole, example: TeamRole.member })
  role: TeamRole;

  @ApiProperty({ enum: TeamInvitationStatus, example: TeamInvitationStatus.pending })
  status: TeamInvitationStatus;

  @ApiProperty({ example: 'Owner Name' })
  inviter_name: string;

  @ApiProperty({ example: 'owner@example.com' })
  inviter_email: string;
}

export class NotificationResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ enum: NotificationType, example: NotificationType.welcome })
  type: NotificationType;

  @ApiProperty({ example: 'Welcome to xFile!' })
  title: string;

  @ApiProperty({ example: 'Your account is ready to upload and share files.' })
  message: string;

  @ApiProperty({ example: false })
  is_read: boolean;

  @ApiPropertyOptional({ example: '2026-12-14T05:30:00.000Z', nullable: true })
  read_at: Date | null;

  @ApiPropertyOptional({ example: 'https://xfile.julylun.io.vn/g/10?path=%2F1%2Ffiles%2Fdoc', nullable: true })
  action_url: string | null;

  @ApiPropertyOptional({ example: 2, nullable: true })
  team_id: number | null;

  @ApiPropertyOptional({ example: 10, nullable: true })
  link_id: number | null;

  @ApiPropertyOptional({ example: 5, nullable: true })
  invitation_id: number | null;

  @ApiPropertyOptional({ type: NotificationInvitationDto, nullable: true })
  invitation?: NotificationInvitationDto | null;

  @ApiProperty({ example: '2026-12-14T05:30:00.000Z' })
  created_at: Date;
}

export class NotificationListResponseDto {
  @ApiProperty({ type: [NotificationResponseDto] })
  notifications: NotificationResponseDto[];

  @ApiProperty({ example: 1 })
  unread_count: number;
}
