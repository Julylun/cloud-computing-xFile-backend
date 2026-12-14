import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  LinkStatus,
  NotificationType,
  TeamInvitationStatus,
  TeamRole,
} from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  NotificationListResponseDto,
  NotificationResponseDto,
} from './dto/notification-response.dto.js';

const EXPIRING_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async createWelcomeNotification(userId: number, displayName?: string): Promise<void> {
    if (!this.prisma.notification) return;
    const name = displayName?.trim() || 'there';
    const dedupeKey = `welcome:${userId}`;

    try {
      await this.prisma.notification.upsert({
        where: { dedupe_key: dedupeKey },
        update: {},
        create: {
          user_id: userId,
          type: NotificationType.welcome,
          title: 'Welcome to xFile!',
          message: `Hi ${name}, welcome to xFile! Upload files or folders (up to 100 MB), create share links, and collaborate with your teams.`,
          action_url: '/create',
          dedupe_key: dedupeKey,
        },
      });
    } catch (error: any) {
      this.logger.warn(`Unable to create welcome notification for user ${userId}: ${error?.message}`);
    }
  }

  async createTeamInviteNotification(params: {
    invitationId: number;
    teamId: number;
    teamName: string;
    inviterName: string;
    inviteeId: number;
    role: TeamRole;
  }): Promise<void> {
    if (!this.prisma.notification) return;
    const roleLabel = params.role === TeamRole.admin ? 'Administrator' : 'Member';

    await this.prisma.notification.create({
      data: {
        user_id: params.inviteeId,
        type: NotificationType.team_invite,
        title: `Team invitation: ${params.teamName}`,
        message: `${params.inviterName} invited you to join "${params.teamName}" as ${roleLabel}. Accept this invitation to join the team.`,
        action_url: '/teams',
        team_id: params.teamId,
        invitation_id: params.invitationId,
      },
    });
  }

  async createFileSharedNotifications(params: {
    recipientUserIds: number[];
    sharerName: string;
    fileName: string;
    linkId: number;
    shareUrl: string;
    teamId?: number;
    teamNames?: string[];
  }): Promise<void> {
    if (!this.prisma.notification) return;
    const uniqueUserIds = [...new Set(params.recipientUserIds.filter((id) => Number.isInteger(id)))];
    if (uniqueUserIds.length === 0) return;

    const teamNames = (params.teamNames ?? []).map((name) => name.trim()).filter(Boolean);
    const isTeamShare = teamNames.length > 0;
    const type = isTeamShare ? NotificationType.team_file_shared : NotificationType.file_shared;
    const title = isTeamShare
      ? `New file shared in ${teamNames.join(', ')}`
      : `${params.sharerName} shared "${params.fileName}" with you`;
    const message = isTeamShare
      ? `${params.sharerName} shared "${params.fileName}" with ${teamNames.join(', ')}. Open the link to view or download.`
      : `${params.sharerName} shared "${params.fileName}" with you. Open the link to view or download.`;

    try {
      await this.prisma.notification.createMany({
        data: uniqueUserIds.map((userId) => ({
          user_id: userId,
          type,
          title,
          message,
          action_url: params.shareUrl,
          link_id: params.linkId,
          team_id: params.teamId ?? null,
        })),
      });
    } catch (error: any) {
      this.logger.warn(`Unable to create share notifications: ${error?.message}`);
    }
  }

  async syncExpiringLinkNotifications(userId: number): Promise<void> {
    if (!this.prisma.link || !this.prisma.notification) return;

    const now = new Date();
    const soon = new Date(now.getTime() + EXPIRING_SOON_WINDOW_MS);

    const expiringLinks = await this.prisma.link.findMany({
      where: {
        status: LinkStatus.active,
        expires_at: {
          gt: now,
          lte: soon,
        },
        file: {
          owner_id: userId,
          deleted_at: null,
        },
      },
      select: {
        id: true,
        title: true,
        expires_at: true,
        file: {
          select: {
            original_name: true,
          },
        },
      },
    });

    if (expiringLinks.length === 0) return;

    const data = expiringLinks
      .filter((link): link is typeof link & { expires_at: Date } => Boolean(link.expires_at))
      .map((link) => {
        const displayName = link.title || link.file.original_name;
        const remainingMs = Math.max(0, link.expires_at.getTime() - now.getTime());
        const remainingHours = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));
        const dedupeKey = `link_expiring:${userId}:${link.id}:${link.expires_at.toISOString()}`;

        return {
          user_id: userId,
          type: NotificationType.link_expiring,
          title: `${displayName} is expiring soon`,
          message: `This share link will expire in about ${remainingHours} ${remainingHours === 1 ? 'hour' : 'hours'}. Review it or create a new link if needed.`,
          action_url: `/share?file=${encodeURIComponent(String(link.id))}`,
          link_id: link.id,
          dedupe_key: dedupeKey,
        };
      });

    if (data.length === 0) return;

    await this.prisma.notification.createMany({
      data,
      skipDuplicates: true,
    });
  }

  async getMyNotifications(
    userId: number,
    unreadOnly = false,
  ): Promise<NotificationListResponseDto> {
    await this.syncExpiringLinkNotifications(userId);

    const [notifications, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: {
          user_id: userId,
          ...(unreadOnly ? { is_read: false } : {}),
        },
        include: {
          invitation: {
            include: {
              team: {
                select: { id: true, name: true, deleted_at: true },
              },
              inviter: {
                select: { id: true, display_name: true, email: true, username: true },
              },
            },
          },
        },
        orderBy: {
          created_at: 'desc',
        },
        take: 100,
      }),
      this.prisma.notification.count({
        where: {
          user_id: userId,
          is_read: false,
        },
      }),
    ]);

    return {
      notifications: notifications.map((item) => this.mapToDto(item)),
      unread_count: unreadCount,
    };
  }

  async getUnreadCount(userId: number): Promise<{ unread_count: number }> {
    await this.syncExpiringLinkNotifications(userId);

    const unreadCount = await this.prisma.notification.count({
      where: {
        user_id: userId,
        is_read: false,
      },
    });

    return { unread_count: unreadCount };
  }

  async markAsRead(
    userId: number,
    notificationId: number,
  ): Promise<{ notification: NotificationResponseDto; unread_count: number }> {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, user_id: userId },
    });

    if (!existing) {
      throw new NotFoundException('Không tìm thấy thông báo');
    }

    const updated = await this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        is_read: true,
        read_at: existing.read_at ?? new Date(),
      },
      include: {
        invitation: {
          include: {
            team: {
              select: { id: true, name: true, deleted_at: true },
            },
            inviter: {
              select: { id: true, display_name: true, email: true, username: true },
            },
          },
        },
      },
    });

    const unreadCount = await this.prisma.notification.count({
      where: { user_id: userId, is_read: false },
    });

    return {
      notification: this.mapToDto(updated),
      unread_count: unreadCount,
    };
  }

  async markAllAsRead(userId: number): Promise<{ updated_count: number; unread_count: number }> {
    const result = await this.prisma.notification.updateMany({
      where: {
        user_id: userId,
        is_read: false,
      },
      data: {
        is_read: true,
        read_at: new Date(),
      },
    });

    return {
      updated_count: result.count,
      unread_count: 0,
    };
  }

  async acceptTeamInvite(
    userId: number,
    notificationId: number,
  ): Promise<{
    message: string;
    team_id: number;
    notification: NotificationResponseDto;
    unread_count: number;
  }> {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, user_id: userId },
      include: {
        invitation: {
          include: {
            team: {
              select: { id: true, name: true, deleted_at: true },
            },
            inviter: {
              select: { id: true, display_name: true, email: true, username: true },
            },
            invitee: {
              select: { id: true, display_name: true, email: true, username: true },
            },
          },
        },
      },
    });

    if (!notification || notification.type !== NotificationType.team_invite || !notification.invitation) {
      throw new NotFoundException('Không tìm thấy lời mời tham gia team');
    }

    const invitation = notification.invitation;
    if (invitation.invitee_id !== userId) {
      throw new ForbiddenException('Bạn không có quyền phản hồi lời mời này');
    }

    if (invitation.status !== TeamInvitationStatus.pending) {
      throw new BadRequestException('Lời mời này đã được xử lý trước đó');
    }

    if (invitation.team.deleted_at !== null) {
      await this.prisma.$transaction([
        this.prisma.teamInvitation.update({
          where: { id: invitation.id },
          data: { status: TeamInvitationStatus.declined },
        }),
        this.prisma.notification.update({
          where: { id: notification.id },
          data: { is_read: true, read_at: new Date() },
        }),
      ]);
      throw new NotFoundException('Team này đã bị xóa hoặc không còn tồn tại');
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.teamInvitation.update({
        where: { id: invitation.id },
        data: { status: TeamInvitationStatus.accepted },
      }),
      this.prisma.teamMember.upsert({
        where: {
          team_id_user_id: {
            team_id: invitation.team_id,
            user_id: userId,
          },
        },
        update: {},
        create: {
          team_id: invitation.team_id,
          user_id: userId,
          role: invitation.role,
        },
      }),
      this.prisma.notification.update({
        where: { id: notification.id },
        data: {
          is_read: true,
          read_at: now,
        },
      }),
    ]);

    if (invitation.inviter_id !== userId) {
      const inviteeName =
        invitation.invitee?.display_name || invitation.invitee?.username || invitation.invitee?.email || 'A user';
      await this.prisma.notification
        .create({
          data: {
            user_id: invitation.inviter_id,
            type: NotificationType.team_joined,
            title: `${inviteeName} joined ${invitation.team.name}`,
            message: `${inviteeName} accepted your invitation and is now a member of "${invitation.team.name}".`,
            action_url: '/teams',
            team_id: invitation.team_id,
          },
        })
        .catch(() => undefined);
    }

    const [updatedNotification, unreadCount] = await Promise.all([
      this.prisma.notification.findUnique({
        where: { id: notification.id },
        include: {
          invitation: {
            include: {
              team: { select: { id: true, name: true, deleted_at: true } },
              inviter: { select: { id: true, display_name: true, email: true, username: true } },
            },
          },
        },
      }),
      this.prisma.notification.count({
        where: { user_id: userId, is_read: false },
      }),
    ]);

    return {
      message: `Bạn đã tham gia nhóm "${invitation.team.name}" thành công`,
      team_id: invitation.team_id,
      notification: this.mapToDto(updatedNotification ?? {
        ...notification,
        is_read: true,
        read_at: now,
        invitation: { ...invitation, status: TeamInvitationStatus.accepted },
      }),
      unread_count: unreadCount,
    };
  }

  async declineTeamInvite(
    userId: number,
    notificationId: number,
  ): Promise<{
    message: string;
    notification: NotificationResponseDto;
    unread_count: number;
  }> {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, user_id: userId },
      include: {
        invitation: {
          include: {
            team: { select: { id: true, name: true, deleted_at: true } },
            inviter: { select: { id: true, display_name: true, email: true, username: true } },
          },
        },
      },
    });

    if (!notification || notification.type !== NotificationType.team_invite || !notification.invitation) {
      throw new NotFoundException('Không tìm thấy lời mời tham gia team');
    }

    const invitation = notification.invitation;
    if (invitation.invitee_id !== userId) {
      throw new ForbiddenException('Bạn không có quyền phản hồi lời mời này');
    }

    if (invitation.status !== TeamInvitationStatus.pending) {
      throw new BadRequestException('Lời mời này đã được xử lý trước đó');
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.teamInvitation.update({
        where: { id: invitation.id },
        data: { status: TeamInvitationStatus.declined },
      }),
      this.prisma.notification.update({
        where: { id: notification.id },
        data: {
          is_read: true,
          read_at: now,
        },
      }),
    ]);

    const [updatedNotification, unreadCount] = await Promise.all([
      this.prisma.notification.findUnique({
        where: { id: notification.id },
        include: {
          invitation: {
            include: {
              team: { select: { id: true, name: true, deleted_at: true } },
              inviter: { select: { id: true, display_name: true, email: true, username: true } },
            },
          },
        },
      }),
      this.prisma.notification.count({
        where: { user_id: userId, is_read: false },
      }),
    ]);

    return {
      message: 'Đã từ chối lời mời tham gia team',
      notification: this.mapToDto(updatedNotification ?? {
        ...notification,
        is_read: true,
        read_at: now,
        invitation: { ...invitation, status: TeamInvitationStatus.declined },
      }),
      unread_count: unreadCount,
    };
  }

  private mapToDto(item: any): NotificationResponseDto {
    return {
      id: item.id,
      type: item.type,
      title: item.title,
      message: item.message,
      is_read: item.is_read,
      read_at: item.read_at ?? null,
      action_url: item.action_url ?? null,
      team_id: item.team_id ?? null,
      link_id: item.link_id ?? null,
      invitation_id: item.invitation_id ?? null,
      invitation: item.invitation
        ? {
            id: item.invitation.id,
            team_id: item.invitation.team_id,
            team_name: item.invitation.team?.name ?? '',
            role: item.invitation.role,
            status: item.invitation.status,
            inviter_name:
              item.invitation.inviter?.display_name ||
              item.invitation.inviter?.username ||
              item.invitation.inviter?.email ||
              'Team admin',
            inviter_email: item.invitation.inviter?.email ?? '',
          }
        : null,
      created_at: item.created_at,
    };
  }
}
