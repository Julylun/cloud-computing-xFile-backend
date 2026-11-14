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
      user: {
        findFirst: vi.fn(),
      },
    };

    service = new TeamsService(prismaMock);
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
    it('thêm thành viên đã có tài khoản active', async () => {
      prismaMock.team.findFirst.mockResolvedValue(teamFixture());
      prismaMock.user.findFirst.mockResolvedValue({ id: 3 });

      await service.addMember(1, 1, { email: 'new@example.com' });

      expect(prismaMock.teamMember.create).toHaveBeenCalledWith({
        data: { team_id: 1, user_id: 3, role: TeamRole.member },
      });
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
});
