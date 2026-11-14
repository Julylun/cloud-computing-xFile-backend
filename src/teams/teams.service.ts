import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TeamRole } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AddMemberDto } from './dto/add-member.dto.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import type { TeamResponseDto } from './dto/team-response.dto.js';
import { UpdateTeamDto } from './dto/update-team.dto.js';

type TeamWithMembers = {
  id: number;
  name: string;
  owner_id: number;
  created_at: Date;
  team_members: Array<{
    user_id: number;
    role: TeamRole;
    joined_at: Date;
    user: { id: number; email: string; display_name: string };
  }>;
};

@Injectable()
export class TeamsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * D1 — Tạo team mới. Người tạo tự động trở thành owner và là thành viên đầu tiên.
   */
  async createTeam(userId: number, dto: CreateTeamDto): Promise<TeamResponseDto> {
    const team = await this.prisma.team.create({
      data: {
        name: dto.name.trim(),
        owner_id: userId,
        team_members: {
          create: {
            user_id: userId,
            role: TeamRole.owner,
          },
        },
      },
      include: {
        team_members: {
          include: {
            user: {
              select: { id: true, email: true, display_name: true },
            },
          },
          orderBy: { joined_at: 'asc' },
        },
      },
    });

    return this.mapToResponse(team);
  }

  /**
   * Danh sách team mà người dùng hiện tại đang là thành viên (kể cả team tự tạo).
   *
   * Có 2 bộ lọc độc lập, quan hệ OR:
   * - team_name: tên team chứa từ khóa.
   * - username: có ít nhất 1 thành viên có username chứa từ khóa.
   *
   * So khớp không phân biệt hoa thường.
   */
  async getMyTeams(
    userId: number,
    filters: { team_name?: string; username?: string } = {},
  ): Promise<TeamResponseDto[]> {
    const teamName = filters.team_name?.trim();
    const username = filters.username?.trim();
    const searchConditions = [
      ...(teamName
        ? [
            {
              name: {
                contains: teamName,
                mode: 'insensitive' as const,
              },
            },
          ]
        : []),
      ...(username
        ? [
            {
              team_members: {
                some: {
                  user: {
                    username: {
                      contains: username,
                      mode: 'insensitive' as const,
                    },
                  },
                },
              },
            },
          ]
        : []),
    ];

    const memberships = await this.prisma.teamMember.findMany({
      where: {
        user_id: userId,
        team: {
          deleted_at: null,
          ...(searchConditions.length ? { OR: searchConditions } : {}),
        },
      },
      include: {
        team: {
          include: {
            team_members: {
              include: {
                user: {
                  select: { id: true, email: true, display_name: true },
                },
              },
              orderBy: { joined_at: 'asc' },
            },
          },
        },
      },
      orderBy: { joined_at: 'asc' },
    });

    return memberships.map((membership) => this.mapToResponse(membership.team));
  }

  /**
   * Chi tiết 1 team kèm danh sách thành viên. Chỉ thành viên của team mới xem được.
   */
  async getTeamDetail(userId: number, teamId: number): Promise<TeamResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsMember(team, userId);

    return this.mapToResponse(team);
  }

  /**
   * D2 — Đổi tên team. Chỉ owner mới có quyền thực hiện.
   */
  async renameTeam(
    userId: number,
    teamId: number,
    dto: UpdateTeamDto,
  ): Promise<TeamResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsOwner(team, userId);

    const updated = await this.prisma.team.update({
      where: { id: teamId },
      data: { name: dto.name.trim() },
      include: {
        team_members: {
          include: {
            user: {
              select: { id: true, email: true, display_name: true },
            },
          },
          orderBy: { joined_at: 'asc' },
        },
      },
    });

    return this.mapToResponse(updated);
  }

  /**
   * D3 — Thêm thành viên vào team theo email. Chỉ owner mới có quyền thực hiện.
   */
  async addMember(
    userId: number,
    teamId: number,
    dto: AddMemberDto,
  ): Promise<TeamResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsOwner(team, userId);

    if (dto.role === TeamRole.owner) {
      throw new BadRequestException('Không thể gán vai trò owner qua API này');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        email: dto.email,
        deleted_at: null,
        status: 'active',
      },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException(
        'Không tìm thấy người dùng với email này hoặc tài khoản chưa kích hoạt',
      );
    }

    const alreadyMember = team.team_members.some((member) => member.user_id === user.id);
    if (alreadyMember) {
      throw new ConflictException('Người dùng này đã là thành viên của team');
    }

    await this.prisma.teamMember.create({
      data: {
        team_id: teamId,
        user_id: user.id,
        role: dto.role ?? TeamRole.member,
      },
    });

    return this.getTeamDetail(userId, teamId);
  }

  /**
   * D3 — Xóa thành viên khỏi team. Chỉ owner mới có quyền thực hiện.
   * Không thể xóa chính owner (phải dùng cơ chế khác để giải tán/chuyển quyền team).
   */
  async removeMember(
    userId: number,
    teamId: number,
    memberUserId: number,
  ): Promise<TeamResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsOwner(team, userId);

    if (memberUserId === team.owner_id) {
      throw new BadRequestException('Không thể xóa chủ sở hữu khỏi team');
    }

    const member = team.team_members.find((m) => m.user_id === memberUserId);
    if (!member) {
      throw new NotFoundException('Người dùng này không phải là thành viên của team');
    }

    await this.prisma.teamMember.delete({
      where: {
        team_id_user_id: {
          team_id: teamId,
          user_id: memberUserId,
        },
      },
    });

    return this.getTeamDetail(userId, teamId);
  }

  /**
   * Thành viên (không phải owner) tự rời khỏi team.
   *
   * Owner không được rời vì team sẽ không còn chủ sở hữu;
   * owner phải dùng API xóa team.
   */
  async leaveTeam(
    userId: number,
    teamId: number,
  ): Promise<{ message: string }> {
    const team = await this.findTeamOrThrow(teamId);

    if (team.owner_id === userId) {
      throw new BadRequestException(
        'Chủ sở hữu không thể rời team. Hãy xóa team nếu không còn sử dụng.',
      );
    }

    const membership = team.team_members.find(
      (member) => member.user_id === userId,
    );

    if (!membership) {
      throw new ForbiddenException('Bạn không phải thành viên của team này');
    }

    await this.prisma.teamMember.delete({
      where: {
        team_id_user_id: {
          team_id: teamId,
          user_id: userId,
        },
      },
    });

    return { message: 'Đã rời team thành công' };
  }

  /**
   * Xóa mềm team. Chỉ owner mới có quyền thực hiện.
   *
   * Dùng deleted_at thay vì xóa cứng để giữ lịch sử thành viên
   * và tránh ảnh hưởng tới các link đã chia sẻ cho team.
   */
  async deleteTeam(
    userId: number,
    teamId: number,
  ): Promise<{ message: string }> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsOwner(team, userId);

    await this.prisma.team.update({
      where: { id: teamId },
      data: { deleted_at: new Date() },
    });

    return { message: 'Đã xóa team thành công' };
  }

  private async findTeamOrThrow(teamId: number): Promise<TeamWithMembers> {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, deleted_at: null },
      include: {
        team_members: {
          include: {
            user: {
              select: { id: true, email: true, display_name: true },
            },
          },
          orderBy: { joined_at: 'asc' },
        },
      },
    });

    if (!team) {
      throw new NotFoundException('Không tìm thấy team');
    }

    return team;
  }

  private assertIsOwner(team: { owner_id: number }, userId: number): void {
    if (team.owner_id !== userId) {
      throw new ForbiddenException(
        'Chỉ chủ sở hữu team mới có quyền thực hiện thao tác này',
      );
    }
  }

  private assertIsMember(team: TeamWithMembers, userId: number): void {
    const isMember = team.team_members.some((member) => member.user_id === userId);
    if (!isMember) {
      throw new ForbiddenException('Bạn không phải thành viên của team này');
    }
  }

  private mapToResponse(team: TeamWithMembers): TeamResponseDto {
    return {
      id: team.id,
      name: team.name,
      owner_id: team.owner_id,
      created_at: team.created_at,
      members: team.team_members.map((member) => ({
        user_id: member.user_id,
        email: member.user.email,
        display_name: member.user.display_name,
        role: member.role,
        joined_at: member.joined_at,
      })),
    };
  }
}
