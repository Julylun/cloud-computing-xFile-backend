import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NotificationType,
  TeamInvitationStatus,
  TeamRole,
} from '../generated/prisma/enums.js';
import { NotificationsService } from './notifications.service.js';

describe('NotificationsService', () => {
  let prismaMock: any;
  let service: NotificationsService;

  beforeEach(() => {
    prismaMock = {
      notification: {
        upsert: vi.fn().mockResolvedValue({}),
        create: vi.fn().mockResolvedValue({}),
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue(null),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        count: vi.fn().mockResolvedValue(0),
      },
      link: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      teamInvitation: {
        update: vi.fn().mockResolvedValue({}),
      },
      teamMember: {
        upsert: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    };

    service = new NotificationsService(prismaMock);
  });

  it('tạo thông báo welcome duy nhất cho tài khoản mới bằng dedupe_key', async () => {
    await service.createWelcomeNotification(12, 'Minh');

    expect(prismaMock.notification.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { dedupe_key: 'welcome:12' },
        create: expect.objectContaining({
          user_id: 12,
          type: NotificationType.welcome,
          title: 'Welcome to xFile!',
        }),
      }),
    );
  });

  it('tự động đồng bộ thông báo cho link sắp hết hạn trong 24h', async () => {
    const expiresAt = new Date(Date.now() + 5 * 60 * 60 * 1000);
    prismaMock.link.findMany.mockResolvedValue([
      {
        id: 42,
        title: 'Bao cao.pdf',
        expires_at: expiresAt,
        file: { original_name: 'Bao cao.pdf' },
      },
    ]);
    prismaMock.notification.count.mockResolvedValue(1);

    const res = await service.getUnreadCount(1);

    expect(res.unread_count).toBe(1);
    expect(prismaMock.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skipDuplicates: true,
        data: [
          expect.objectContaining({
            user_id: 1,
            type: NotificationType.link_expiring,
            link_id: 42,
            action_url: '/share?file=42',
            dedupe_key: `link_expiring:1:42:${expiresAt.toISOString()}`,
          }),
        ],
      }),
    );
  });

  it('acceptTeamInvite thêm thành viên vào team, đánh dấu đã đọc và thông báo cho người mời', async () => {
    const inviteNotif = {
      id: 7,
      user_id: 3,
      type: NotificationType.team_invite,
      title: 'Team invitation: Cloud Team',
      message: 'Owner invited you',
      is_read: false,
      read_at: null,
      action_url: '/teams',
      team_id: 5,
      link_id: null,
      invitation_id: 9,
      created_at: new Date(),
      invitation: {
        id: 9,
        team_id: 5,
        inviter_id: 1,
        invitee_id: 3,
        role: TeamRole.member,
        status: TeamInvitationStatus.pending,
        team: { id: 5, name: 'Cloud Team', deleted_at: null },
        inviter: { id: 1, display_name: 'Owner', email: 'owner@example.com', username: 'owner' },
        invitee: { id: 3, display_name: 'New Member', email: 'new@example.com', username: 'newm' },
      },
    };
    prismaMock.notification.findFirst.mockResolvedValue(inviteNotif);
    prismaMock.notification.findUnique.mockResolvedValue({
      ...inviteNotif,
      is_read: true,
      invitation: { ...inviteNotif.invitation, status: TeamInvitationStatus.accepted },
    });
    prismaMock.notification.count.mockResolvedValue(0);

    const res = await service.acceptTeamInvite(3, 7);

    expect(res.team_id).toBe(5);
    expect(res.unread_count).toBe(0);
    expect(prismaMock.teamInvitation.update).toHaveBeenCalledWith({
      where: { id: 9 },
      data: { status: TeamInvitationStatus.accepted },
    });
    expect(prismaMock.teamMember.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { team_id: 5, user_id: 3, role: TeamRole.member },
      }),
    );
    expect(prismaMock.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          user_id: 1,
          type: NotificationType.team_joined,
          team_id: 5,
        }),
      }),
    );
  });

  it('declineTeamInvite từ chối lời mời và không thêm vào team_members', async () => {
    const inviteNotif = {
      id: 8,
      user_id: 3,
      type: NotificationType.team_invite,
      title: 'Team invitation: Cloud Team',
      message: 'Owner invited you',
      is_read: false,
      read_at: null,
      action_url: '/teams',
      team_id: 5,
      link_id: null,
      invitation_id: 10,
      created_at: new Date(),
      invitation: {
        id: 10,
        team_id: 5,
        inviter_id: 1,
        invitee_id: 3,
        role: TeamRole.member,
        status: TeamInvitationStatus.pending,
        team: { id: 5, name: 'Cloud Team', deleted_at: null },
        inviter: { id: 1, display_name: 'Owner', email: 'owner@example.com', username: 'owner' },
      },
    };
    prismaMock.notification.findFirst.mockResolvedValue(inviteNotif);
    prismaMock.notification.findUnique.mockResolvedValue({
      ...inviteNotif,
      is_read: true,
      invitation: { ...inviteNotif.invitation, status: TeamInvitationStatus.declined },
    });
    prismaMock.notification.count.mockResolvedValue(0);

    const res = await service.declineTeamInvite(3, 8);

    expect(res.unread_count).toBe(0);
    expect(prismaMock.teamInvitation.update).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { status: TeamInvitationStatus.declined },
    });
    expect(prismaMock.teamMember.upsert).not.toHaveBeenCalled();
  });

  it('từ chối accept lời mời đã được xử lý trước đó', async () => {
    prismaMock.notification.findFirst.mockResolvedValue({
      id: 7,
      user_id: 3,
      type: NotificationType.team_invite,
      invitation: {
        id: 9,
        team_id: 5,
        inviter_id: 1,
        invitee_id: 3,
        role: TeamRole.member,
        status: TeamInvitationStatus.accepted,
        team: { id: 5, name: 'Cloud Team', deleted_at: null },
      },
    });

    await expect(service.acceptTeamInvite(3, 7)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('trả về 404 khi đánh dấu đã đọc thông báo không tồn tại', async () => {
    prismaMock.notification.findFirst.mockResolvedValue(null);

    await expect(service.markAsRead(1, 999)).rejects.toBeInstanceOf(NotFoundException);
  });
});
