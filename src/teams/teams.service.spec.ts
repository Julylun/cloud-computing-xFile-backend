import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TeamRole } from '../generated/prisma/enums.js';
import { TeamsService } from './teams.service.js';

describe('TeamsService - Quản lý team (D1-D3)', () => {
  let service: TeamsService;
  let prismaMock: any;
  let linksMock: any;
  let shareNotificationMock: any;
  let notificationsMock: any;

  const teamFixture = (overrides: Record<string, unknown> = {}) => ({
    id: 1,
    name: 'Nhóm đồ án A',
    owner_id: 1,
    deleted_at: null,
    created_at: new Date('2026-11-01T00:00:00.000Z'),
    team_members: [
      {
        user_id: 1,
        role: TeamRole.owner,
        joined_at: new Date('2026-11-01T00:00:00.000Z'),
        user: { id: 1, email: 'owner@example.com', display_name: 'Owner' },
      },
      {
        user_id: 2,
        role: TeamRole.member,
        joined_at: new Date('2026-11-02T00:00:00.000Z'),
        user: { id: 2, email: 'member@example.com', display_name: 'Member' },
      },
    ],
    ...overrides,
  });

  beforeEach(() => {
    prismaMock = {
      team: {
        create: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
      teamMember: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({}),
        delete: vi.fn().mockResolvedValue({}),
      },
      teamInvitation: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 55 }),
      },
      user: {
        findFirst: vi.fn(),
      },
      linkTeam: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
        delete: vi.fn().mockResolvedValue({}),
      },
      link: {
        findFirst: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockImplementation(async (promises) => Promise.all(promises)),
    };

    linksMock = {
      downloadLink: vi.fn().mockResolvedValue({
        filePath: '/uploads/storage/test.docx',
        originalName: 'test.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: 1024n,
      }),
    };

    shareNotificationMock = {
      sendFileSharedNotification: vi.fn().mockResolvedValue(undefined),
    };

    notificationsMock = {
      createTeamInviteNotification: vi.fn().mockResolvedValue(undefined),
      createFileSharedNotifications: vi.fn().mockResolvedValue(undefined),
    };

    service = new TeamsService(prismaMock, linksMock, shareNotificationMock, notificationsMock);
  });

  describe('createTeam (D1)', () => {
    it('tạo team và gán người tạo làm owner', async () => {
      prismaMock.team.create.mockResolvedValue(teamFixture());

      const result = await service.createTeam(1, { name: '  Nhóm đồ án A  ' });

      expect(prismaMock.team.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'Nhóm đồ án A',
            owner_id: 1,
            team_members: {
              create: { user_id: 1, role: TeamRole.owner },
            },
          }),
        }),
      );
      expect(result.members).toHaveLength(2);
      expect(result.members[0].role).toBe(TeamRole.owner);
    });
  });

  describe('getTeamDetail', () => {
    it('owner xem chi tiết team kèm danh sách thành viên', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      const result = await service.getTeamDetail(1, 1);

      expect(result.id).toBe(1);
      expect(result.members).toHaveLength(2);
      expect(result.members[0].role).toBe(TeamRole.owner);
    });

    it('thành viên thường không được xem chi tiết team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(
        service.getTeamDetail(2, 1),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('người ngoài team không được xem chi tiết team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(
        service.getTeamDetail(99, 1),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('team không tồn tại hoặc đã xóa mềm trả 404', async () => {
      prismaMock.team.findFirst.mockResolvedValue(null);

      await expect(
        service.getTeamDetail(1, 123),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('renameTeam (D2)', () => {
    it('owner đổi tên team thành công', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.team.update.mockResolvedValue(
        teamFixture({ name: 'Tên mới' }),
      );

      const result = await service.renameTeam(1, 1, { name: 'Tên mới' });

      expect(result.name).toBe('Tên mới');
    });

    it('thành viên thường không được đổi tên team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(
        service.renameTeam(2, 1, { name: 'Tên mới' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prismaMock.team.update).not.toHaveBeenCalled();
    });

    it('team đã bị xóa mềm trả về 404', async () => {
      prismaMock.team.findFirst.mockResolvedValue(null);

      await expect(
        service.renameTeam(1, 1, { name: 'Tên mới' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('addMember (D3)', () => {
    it('gửi lời mời tham gia nhóm và thông báo cho thành viên được mời (cần accept mới vào nhóm)', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.user.findFirst.mockResolvedValue({ id: 3 });

      await service.addMember(1, 1, { email: 'new@example.com' });

      expect(prismaMock.teamInvitation.create).toHaveBeenCalledWith({
        data: {
          team_id: 1,
          inviter_id: 1,
          invitee_id: 3,
          role: TeamRole.member,
          status: 'pending',
        },
      });
      expect(prismaMock.teamMember.create).not.toHaveBeenCalled();
      expect(notificationsMock.createTeamInviteNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          invitationId: 55,
          teamId: 1,
          teamName: 'Nhóm đồ án A',
          inviteeId: 3,
          role: TeamRole.member,
        }),
      );
    });

    it('không cho gán role owner qua API thêm thành viên', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(
        service.addMember(1, 1, {
          email: 'new@example.com',
          role: TeamRole.owner,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('removeMember (D3)', () => {
    it('không thể xóa owner khỏi team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(
        service.removeMember(1, 1, 1),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('deleteTeam', () => {
    it('owner xóa mềm team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      const result = await service.deleteTeam(1, 1);

      expect(result.message).toContain('thành công');
      expect(prismaMock.team.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { deleted_at: expect.any(Date) },
      });
    });

    it('thành viên thường không được xóa team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(
        service.deleteTeam(2, 1),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prismaMock.team.update).not.toHaveBeenCalled();
    });
  });

  describe('getMyTeams', () => {
    it('chỉ trả về team chưa bị xóa và sắp theo ngày tham gia', async () => {
      prismaMock.teamMember.findMany.mockResolvedValue([
        { team: teamFixture() },
      ]);

      const result = await service.getMyTeams(1);

      expect(prismaMock.teamMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user_id: 1, team: { deleted_at: null } },
        }),
      );
      expect(result).toHaveLength(1);
    });

    it('tìm theo team_name hoặc username thành viên, không phân biệt hoa thường', async () => {
      prismaMock.teamMember.findMany.mockResolvedValue([
        { team: teamFixture() },
      ]);

      await service.getMyTeams(1, {
        team_name: '  Nhom  ',
        username: '  NhuAn  ',
      });

      expect(prismaMock.teamMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            user_id: 1,
            team: {
              deleted_at: null,
              OR: [
                {
                  name: {
                    contains: 'Nhom',
                    mode: 'insensitive',
                  },
                },
                {
                  team_members: {
                    some: {
                      user: {
                        username: {
                          contains: 'NhuAn',
                          mode: 'insensitive',
                        },
                      },
                    },
                  },
                },
              ],
            },
          },
        }),
      );
    });

    it('chỉ lọc tên team khi không truyền username', async () => {
      await service.getMyTeams(1, { team_name: 'Nhóm A' });

      expect(prismaMock.teamMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            user_id: 1,
            team: {
              deleted_at: null,
              OR: [
                {
                  name: {
                    contains: 'Nhóm A',
                    mode: 'insensitive',
                  },
                },
              ],
            },
          },
        }),
      );
    });

    it('chỉ lọc username khi không truyền team_name', async () => {
      await service.getMyTeams(1, { username: 'member' });

      expect(prismaMock.teamMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            user_id: 1,
            team: {
              deleted_at: null,
              OR: [
                {
                  team_members: {
                    some: {
                      user: {
                        username: {
                          contains: 'member',
                          mode: 'insensitive',
                        },
                      },
                    },
                  },
                },
              ],
            },
          },
        }),
      );
    });

    it('không thêm điều kiện tìm kiếm khi cả hai bộ lọc đều rỗng', async () => {
      await service.getMyTeams(1, {
        team_name: '   ',
        username: '  ',
      });

      expect(prismaMock.teamMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user_id: 1, team: { deleted_at: null } },
        }),
      );
    });
  });

  describe('D6 — Team role: updateMemberRole & transferOwnership', () => {
    it('owner cập nhật role của member thành admin', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.teamMember.update = vi.fn().mockResolvedValue({});

      await service.updateMemberRole(1, 1, 2, { role: TeamRole.admin });

      expect(prismaMock.teamMember.update).toHaveBeenCalledWith({
        where: { team_id_user_id: { team_id: 1, user_id: 2 } },
        data: { role: TeamRole.admin },
      });
    });

    it('thành viên thường không được cập nhật role người khác', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(
        service.updateMemberRole(2, 1, 2, { role: TeamRole.admin }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('không được đổi role của owner qua updateMemberRole', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(
        service.updateMemberRole(1, 1, 1, { role: TeamRole.member }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('owner chuyển giao quyền sở hữu team cho thành viên khác', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.team.update = vi.fn().mockResolvedValue({});
      prismaMock.teamMember.update = vi.fn().mockResolvedValue({});

      await service.transferOwnership(1, 1, { new_owner_user_id: 2 });

      expect(prismaMock.$transaction).toHaveBeenCalledOnce();
      expect(prismaMock.team.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { owner_id: 2 },
      });
    });

    it('từ chối chuyển giao quyền cho người ngoài team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(
        service.transferOwnership(1, 1, { new_owner_user_id: 999 }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('D4 — Quản lý links trong team', () => {
    const linkFixture = () => ({
      id: 10,
      slug: '1/files/bao-cao',
      access_mode: 'private',
      expiry_mode: 'none',
      expires_at: null,
      status: 'active',
      download_count: 5,
      created_at: new Date(),
      file: {
        id: 100,
        original_name: 'bao-cao.pdf',
        size_bytes: BigInt(2048),
        mime_type: 'application/pdf',
        owner_id: 1,
        owner: { id: 1, username: 'owner', display_name: 'Owner', email: 'owner@example.com' },
      },
    });

    it('thành viên trong team xem được danh sách link', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.linkTeam.findMany.mockResolvedValue([
        { team_id: 1, link: linkFixture() },
      ]);

      const links = await service.getTeamLinks(2, 1);

      expect(links).toHaveLength(1);
      expect(links[0].slug).toBe('1/files/bao-cao');
      expect(links[0].file.original_name).toBe('bao-cao.pdf');
    });

    it('người ngoài team không xem được links trong team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(service.getTeamLinks(999, 1)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('chia sẻ link thành công vào team và gửi email thông báo tới thành viên team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.link.findFirst.mockResolvedValue(linkFixture());
      prismaMock.linkTeam.findUnique.mockResolvedValue(null);
      prismaMock.linkTeam.create.mockResolvedValue({});

      const result = await service.shareLinkToTeam(
        1,
        1,
        { link_id: 10 },
        'https://xfile.julylun.io.vn',
      );

      expect(result.id).toBe(10);
      expect(result.full_url).toBe(
        'https://xfile.julylun.io.vn/g/10?path=%2F1%2Ffiles%2Fbao-cao',
      );
      expect(prismaMock.linkTeam.create).toHaveBeenCalledWith({
        data: { link_id: 10, team_id: 1 },
      });
      expect(shareNotificationMock.sendFileSharedNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientEmails: ['member@example.com'],
          teamNames: ['Nhóm đồ án A'],
          shareUrl: 'https://xfile.julylun.io.vn/g/10?path=%2F1%2Ffiles%2Fbao-cao',
        }),
      );
      expect(notificationsMock.createFileSharedNotifications).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientUserIds: [2],
          teamId: 1,
          teamNames: ['Nhóm đồ án A'],
          linkId: 10,
          shareUrl: 'https://xfile.julylun.io.vn/g/10?path=%2F1%2Ffiles%2Fbao-cao',
        }),
      );
    });

    it('gỡ link khỏi team thành công bởi chủ link', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.linkTeam.findUnique.mockResolvedValue({
        link_id: 10,
        team_id: 1,
        link: linkFixture(),
      });
      prismaMock.linkTeam.delete.mockResolvedValue({});

      const result = await service.removeLinkFromTeam(1, 1, 10);

      expect(result.message).toContain('thành công');
      expect(prismaMock.linkTeam.delete).toHaveBeenCalledWith({
        where: { link_id_team_id: { link_id: 10, team_id: 1 } },
      });
    });
  });

  describe('D5 — Share link team với mã QR', () => {
    const linkFixture = () => ({
      id: 10,
      slug: '1/files/bao-cao',
      status: 'active',
      expires_at: new Date('2026-12-31T00:00:00.000Z'),
    });

    it('thành viên lấy mã QR code Data URL thành công', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.linkTeam.findUnique.mockResolvedValue({
        link_id: 10,
        team_id: 1,
        link: linkFixture(),
      });

      const qr = await service.getTeamLinkQr(2, 1, 10, 'https://xfile.julylun.io.vn');

      expect(qr.team_id).toBe(1);
      expect(qr.link_id).toBe(10);
      expect(qr.qr_code).toMatch(/^data:image\/png;base64,/);
      expect(qr.share_url).toBe('https://xfile.julylun.io.vn/g/10?path=%2F1%2Ffiles%2Fbao-cao');
      expect(qr.download_url).toBe(
        'https://xfile.julylun.io.vn/api/backend/1/files/bao-cao/download',
      );
    });

    it('thành viên lấy buffer ảnh PNG của mã QR thành công', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.linkTeam.findUnique.mockResolvedValue({
        link_id: 10,
        team_id: 1,
        link: linkFixture(),
      });

      const buffer = await service.getTeamLinkQrBuffer(2, 1, 10);

      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.length).toBeGreaterThan(0);
    });

    it('người ngoài team không được lấy mã QR link team', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());

      await expect(service.getTeamLinkQr(999, 1, 10)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('tải file thành công bằng URL quét được từ mã QR (downloadByQr)', async () => {
      const currentUser = { id: 2, email: 'member@example.com', display_name: 'Member' };
      const dto = {
        qr_content: 'http://localhost:3000/21/files/link-test-co-mat-khau',
        password: 'mypassword',
      };

      const result = await service.downloadByQr(currentUser, dto);

      expect(linksMock.downloadLink).toHaveBeenCalledWith(
        '21',
        'link-test-co-mat-khau',
        currentUser,
        'mypassword',
      );
      expect(result.originalName).toBe('test.docx');
    });

    it('tải file thành công khi QR content có đuôi /download', async () => {
      const currentUser = { id: 2, email: 'member@example.com', display_name: 'Member' };
      const dto = {
        qr_content: 'http://192.168.1.9:3000/21/files/bao-cao/download',
      };

      await service.downloadByQr(currentUser, dto);

      expect(linksMock.downloadLink).toHaveBeenCalledWith(
        '21',
        'bao-cao',
        currentUser,
        undefined,
      );
    });

    it('tải file thành công khi QR content là link FE dạng /g/<id>?path=... đã URL-encode', async () => {
      const currentUser = { id: 2, email: 'member@example.com', display_name: 'Member' };
      const dto = {
        qr_content: 'https://xfile.julylun.io.vn/g/10?path=%2F21%2Ffiles%2Fbao-cao',
      };

      await service.downloadByQr(currentUser, dto);

      expect(linksMock.downloadLink).toHaveBeenCalledWith(
        '21',
        'bao-cao',
        currentUser,
        undefined,
      );
    });

    it('từ chối khi chuỗi quét QR không đúng định dạng', async () => {
      const currentUser = { id: 2, email: 'member@example.com', display_name: 'Member' };

      await expect(
        service.downloadByQr(currentUser, { qr_content: 'http://google.com/invalid' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
