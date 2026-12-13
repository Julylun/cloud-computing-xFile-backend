import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import QRCode from 'qrcode';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard.js';
import {
  buildDownloadUrl,
  buildShareUrl,
  resolveApiBaseUrl,
  resolveFrontendBaseUrl,
} from '../common/share-url.util.js';
import { ExpiryMode, LinkStatus, TeamInvitationStatus, TeamRole } from '../generated/prisma/enums.js';
import { LinksService } from '../links/links.service.js';
import { ShareNotificationService } from '../mail/share-notification.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AddMemberDto } from './dto/add-member.dto.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import { DownloadByQrDto } from './dto/download-by-qr.dto.js';
import { ShareLinkTeamDto } from './dto/share-link-team.dto.js';
import type { TeamLinkResponseDto } from './dto/team-link-response.dto.js';
import type { TeamQrResponseDto } from './dto/team-qr-response.dto.js';
import type { TeamResponseDto } from './dto/team-response.dto.js';
import { TransferOwnershipDto } from './dto/transfer-ownership.dto.js';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto.js';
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
    user: { id: number; email: string; display_name: string; username?: string };
  }>;
  team_invitations?: Array<{
    id: number;
    invitee_id: number;
    role: TeamRole;
    created_at: Date;
    invitee: { id: number; email: string; display_name: string };
  }>;
};

@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly linksService?: LinksService,
    @Optional()
    private readonly shareNotificationService?: ShareNotificationService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
  ) {}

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
            team_invitations: {
              where: { status: TeamInvitationStatus.pending },
              include: {
                invitee: {
                  select: { id: true, email: true, display_name: true },
                },
              },
              orderBy: { created_at: 'desc' },
            },
          },
        },
      },
      orderBy: { joined_at: 'asc' },
    });

    return memberships.map((membership) => this.mapToResponse(membership.team));
  }

  /**
   * Chi tiết 1 team kèm danh sách thành viên. Chỉ owner hoặc admin của team mới xem được.
   */
  async getTeamDetail(userId: number, teamId: number): Promise<TeamResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsOwner(team, userId);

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
   * D3 & D6 — Thêm thành viên vào team theo email.
   * Owner hoặc Admin có thể thêm thành viên (Admin chỉ được thêm role member).
   */
  async addMember(
    userId: number,
    teamId: number,
    dto: AddMemberDto,
  ): Promise<TeamResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    const callerMember = team.team_members.find((m) => m.user_id === userId);

    if (!callerMember || (team.owner_id !== userId && callerMember.role !== TeamRole.admin)) {
      throw new ForbiddenException('Chỉ chủ sở hữu hoặc quản trị viên team mới có quyền thêm thành viên');
    }

    if (dto.role === TeamRole.owner) {
      throw new BadRequestException('Không thể gán vai trò owner qua API này');
    }

    // Admin chỉ được thêm thành viên với role member
    if (callerMember.role === TeamRole.admin && team.owner_id !== userId && dto.role === TeamRole.admin) {
      throw new ForbiddenException('Chỉ chủ sở hữu team mới có quyền chỉ định quản trị viên (admin)');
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

    const existingInvite = await this.prisma.teamInvitation.findFirst({
      where: {
        team_id: teamId,
        invitee_id: user.id,
        status: TeamInvitationStatus.pending,
      },
    });
    if (existingInvite) {
      throw new ConflictException(
        'Người dùng này đã có lời mời tham gia team đang chờ xác nhận',
      );
    }

    const inviteRole = dto.role ?? TeamRole.member;
    const invitation = await this.prisma.teamInvitation.create({
      data: {
        team_id: teamId,
        inviter_id: userId,
        invitee_id: user.id,
        role: inviteRole,
        status: TeamInvitationStatus.pending,
      },
    });

    const inviterName =
      callerMember.user?.display_name ||
      callerMember.user?.username ||
      callerMember.user?.email ||
      'Team admin';

    await this.notificationsService?.createTeamInviteNotification({
      invitationId: invitation.id,
      teamId: team.id,
      teamName: team.name,
      inviterName,
      inviteeId: user.id,
      role: inviteRole,
    });

    return this.getTeamDetail(team.owner_id, teamId);
  }

  /**
   * D3 & D6 — Xóa thành viên khỏi team.
   * - Owner có thể xóa bất kỳ ai trừ chính mình.
   * - Admin có thể xóa thành viên thường (member).
   * - Thành viên thường có thể tự rời team.
   */
  async removeMember(
    userId: number,
    teamId: number,
    memberUserId: number,
  ): Promise<TeamResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    const callerMember = team.team_members.find((m) => m.user_id === userId);

    if (!callerMember) {
      throw new ForbiddenException('Bạn không phải là thành viên của team này');
    }

    if (memberUserId === team.owner_id) {
      throw new BadRequestException('Không thể xóa chủ sở hữu khỏi team');
    }

    const targetMember = team.team_members.find((m) => m.user_id === memberUserId);
    if (!targetMember) {
      throw new NotFoundException('Người dùng này không phải là thành viên của team');
    }

    // Kiểm tra quyền xóa
    const isOwner = team.owner_id === userId;
    const isAdmin = callerMember.role === TeamRole.admin;
    const isSelf = userId === memberUserId;

    if (!isOwner && !isSelf) {
      if (!isAdmin || targetMember.role === TeamRole.admin) {
        throw new ForbiddenException('Bạn không có quyền xóa thành viên này khỏi team');
      }
    }

    await this.prisma.teamMember.delete({
      where: {
        team_id_user_id: {
          team_id: teamId,
          user_id: memberUserId,
        },
      },
    });

    return this.getTeamDetail(team.owner_id, teamId);
  }

  /**
   * D6 — Phân quyền thành viên: Cập nhật vai trò (admin / member).
   * Chỉ owner của team mới có quyền thực hiện.
   */
  async updateMemberRole(
    userId: number,
    teamId: number,
    memberUserId: number,
    dto: UpdateMemberRoleDto,
  ): Promise<TeamResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsOwner(team, userId);

    if (memberUserId === team.owner_id) {
      throw new BadRequestException('Không thể thay đổi vai trò của chủ sở hữu team qua API này');
    }

    const targetMember = team.team_members.find((m) => m.user_id === memberUserId);
    if (!targetMember) {
      throw new NotFoundException('Người dùng này không phải là thành viên của team');
    }

    await this.prisma.teamMember.update({
      where: {
        team_id_user_id: {
          team_id: teamId,
          user_id: memberUserId,
        },
      },
      data: {
        role: dto.role,
      },
    });

    return this.getTeamDetail(userId, teamId);
  }

  /**
   * D6 — Chuyển quyền chủ sở hữu (Owner) của team cho thành viên khác.
   * Chỉ chủ sở hữu hiện tại mới có quyền thực hiện. Owner cũ sẽ chuyển thành admin.
   */
  async transferOwnership(
    userId: number,
    teamId: number,
    dto: TransferOwnershipDto,
  ): Promise<TeamResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsOwner(team, userId);

    if (dto.new_owner_user_id === userId) {
      throw new BadRequestException('Bạn đã là chủ sở hữu của team này rồi');
    }

    const targetMember = team.team_members.find((m) => m.user_id === dto.new_owner_user_id);
    if (!targetMember) {
      throw new BadRequestException('Người nhận quyền sở hữu phải là thành viên của team');
    }

    await this.prisma.$transaction([
      this.prisma.team.update({
        where: { id: teamId },
        data: { owner_id: dto.new_owner_user_id },
      }),
      this.prisma.teamMember.update({
        where: {
          team_id_user_id: {
            team_id: teamId,
            user_id: userId,
          },
        },
        data: { role: TeamRole.admin },
      }),
      this.prisma.teamMember.update({
        where: {
          team_id_user_id: {
            team_id: teamId,
            user_id: dto.new_owner_user_id,
          },
        },
        data: { role: TeamRole.owner },
      }),
    ]);

    const updated = await this.findTeamOrThrow(teamId);
    return this.mapToResponse(updated);
  }

  /**
   * Xóa mềm team. Chỉ owner mới có quyền thực hiện.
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

  /**
   * D4 — Xem danh sách các links được chia sẻ vào team.
   * Bất kỳ thành viên nào trong team đều có quyền xem.
   */
  async getTeamLinks(
    userId: number,
    teamId: number,
    baseUrl = resolveFrontendBaseUrl(),
  ): Promise<TeamLinkResponseDto[]> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsMember(team, userId);

    const teamLinks = await this.prisma.linkTeam.findMany({
      where: {
        team_id: teamId,
        link: {
          status: { not: LinkStatus.deleted },
        },
      },
      include: {
        link: {
          include: {
            file: {
              include: {
                owner: {
                  select: { id: true, username: true, display_name: true, email: true },
                },
              },
            },
          },
        },
      },
      orderBy: {
        link: { created_at: 'desc' },
      },
    });

    return teamLinks.map((tl) => {
      const link = tl.link;
      const file = link.file;
      const uploader = file.owner ?? {
        id: 0,
        username: 'anonymous',
        display_name: 'Khách',
        email: '',
      };

      return {
        id: link.id,
        slug: link.slug,
        access_mode: link.access_mode,
        expiry_mode: link.expiry_mode,
        expires_at: link.expires_at,
        status: link.status,
        download_count: link.download_count,
        full_url: buildShareUrl(baseUrl, link.id, link.slug),
        file: {
          id: file.id,
          original_name: file.original_name,
          size_bytes: file.size_bytes.toString(),
          mime_type: file.mime_type,
        },
        uploader: {
          id: uploader.id,
          username: uploader.username,
          display_name: uploader.display_name,
          email: uploader.email,
        },
        shared_at: link.created_at,
      };
    });
  }

  /**
   * D4 & D5 — Chia sẻ link vào team (kèm tùy chọn thời gian hết hạn).
   * Chủ link hoặc Quản trị viên/Chủ team có quyền chia sẻ.
   */
  async shareLinkToTeam(
    userId: number,
    teamId: number,
    dto: ShareLinkTeamDto,
    baseUrl = resolveFrontendBaseUrl(),
  ): Promise<TeamLinkResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    const callerMember = this.assertIsMember(team, userId);

    const link = await this.prisma.link.findFirst({
      where: {
        id: dto.link_id,
        status: { not: LinkStatus.deleted },
      },
      include: {
        file: {
          include: {
            owner: {
              select: { id: true, username: true, display_name: true, email: true },
            },
          },
        },
      },
    });

    if (!link) {
      throw new NotFoundException('Không tìm thấy link cần chia sẻ');
    }

    const isLinkOwner = link.file.owner_id === userId;
    const isTeamManager = team.owner_id === userId || callerMember.role === TeamRole.admin;

    if (!isLinkOwner && !isTeamManager) {
      throw new ForbiddenException(
        'Chỉ chủ sở hữu link hoặc quản trị viên team mới có quyền chia sẻ link vào team',
      );
    }

    const existingShare = await this.prisma.linkTeam.findUnique({
      where: {
        link_id_team_id: {
          link_id: dto.link_id,
          team_id: teamId,
        },
      },
    });

    if (existingShare) {
      throw new ConflictException('Link này đã được chia sẻ vào team rồi');
    }

    // Nếu có truyền expires_at (D5 - Share link team có hạn)
    if (dto.expires_at) {
      const expiresAtDate = new Date(dto.expires_at);
      if (isNaN(expiresAtDate.getTime()) || expiresAtDate <= new Date()) {
        throw new BadRequestException('Thời điểm hết hạn (expires_at) phải là thời điểm trong tương lai');
      }

      await this.prisma.link.update({
        where: { id: dto.link_id },
        data: {
          expires_at: expiresAtDate,
          expiry_mode: ExpiryMode.time,
        },
      });
      link.expires_at = expiresAtDate;
      link.expiry_mode = ExpiryMode.time;
    }

    await this.prisma.linkTeam.create({
      data: {
        link_id: dto.link_id,
        team_id: teamId,
      },
    });

    const shareUrl = buildShareUrl(baseUrl, link.id, link.slug);
    const otherMembers = team.team_members.filter((member) => member.user_id !== userId);
    const recipientEmails = otherMembers
      .filter((member) => Boolean(member.user?.email))
      .map((member) => member.user.email);
    const recipientUserIds = otherMembers.map((member) => member.user_id);
    const sharer = callerMember.user;
    const sharerName = sharer?.display_name || sharer?.username || 'Một thành viên xFile';

    if (this.shareNotificationService && recipientEmails.length > 0) {
      await this.shareNotificationService.sendFileSharedNotification({
        recipientEmails,
        sharerName,
        sharerEmail: sharer?.email,
        fileName: link.title || link.file.original_name,
        fileSizeBytes: link.file.size_bytes,
        shareUrl,
        teamNames: [team.name],
        accessMode: link.access_mode,
        expiresAt: link.expires_at,
        maxAccessCount: link.max_access_count,
      });
    }

    if (this.notificationsService && recipientUserIds.length > 0) {
      await this.notificationsService.createFileSharedNotifications({
        recipientUserIds,
        sharerName,
        fileName: link.title || link.file.original_name,
        linkId: link.id,
        shareUrl,
        teamId: team.id,
        teamNames: [team.name],
      });
    }

    const file = link.file;
    const uploader = file.owner ?? {
      id: 0,
      username: 'anonymous',
      display_name: 'Khách',
      email: '',
    };

    return {
      id: link.id,
      slug: link.slug,
      access_mode: link.access_mode,
      expiry_mode: link.expiry_mode,
      expires_at: link.expires_at,
      status: link.status,
      download_count: link.download_count,
      full_url: shareUrl,
      file: {
        id: file.id,
        original_name: file.original_name,
        size_bytes: file.size_bytes.toString(),
        mime_type: file.mime_type,
      },
      uploader: {
        id: uploader.id,
        username: uploader.username,
        display_name: uploader.display_name,
        email: uploader.email,
      },
      shared_at: new Date(),
    };
  }

  /**
   * D4 — Gỡ link khỏi team.
   * Chủ link hoặc Chủ sở hữu / Quản trị viên team có quyền gỡ link.
   */
  async removeLinkFromTeam(
    userId: number,
    teamId: number,
    linkId: number,
  ): Promise<{ message: string }> {
    const team = await this.findTeamOrThrow(teamId);
    const callerMember = this.assertIsMember(team, userId);

    const linkTeam = await this.prisma.linkTeam.findUnique({
      where: {
        link_id_team_id: {
          link_id: linkId,
          team_id: teamId,
        },
      },
      include: {
        link: {
          include: {
            file: true,
          },
        },
      },
    });

    if (!linkTeam) {
      throw new NotFoundException('Link này chưa được chia sẻ trong team');
    }

    const isLinkOwner = linkTeam.link.file.owner_id === userId;
    const isTeamManager = team.owner_id === userId || callerMember.role === TeamRole.admin;

    if (!isLinkOwner && !isTeamManager) {
      throw new ForbiddenException(
        'Bạn không có quyền gỡ link này khỏi team (chỉ chủ link hoặc quản trị viên team)',
      );
    }

    await this.prisma.linkTeam.delete({
      where: {
        link_id_team_id: {
          link_id: linkId,
          team_id: teamId,
        },
      },
    });

    return { message: 'Đã gỡ link khỏi team thành công' };
  }

  /**
   * D5 — Lấy mã QR code chia sẻ link team dạng Data URL base64 image.
   * Thành viên của team có thể lấy mã QR để quét tải link.
   */
  async getTeamLinkQr(
    userId: number,
    teamId: number,
    linkId: number,
    baseUrl = resolveFrontendBaseUrl(),
    downloadBaseUrl = resolveApiBaseUrl(undefined, baseUrl),
  ): Promise<TeamQrResponseDto> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsMember(team, userId);

    const linkTeam = await this.prisma.linkTeam.findUnique({
      where: {
        link_id_team_id: {
          link_id: linkId,
          team_id: teamId,
        },
      },
      include: {
        link: true,
      },
    });

    if (!linkTeam || linkTeam.link.status === LinkStatus.deleted) {
      throw new NotFoundException('Không tìm thấy link này trong danh sách chia sẻ của team');
    }

    const shareUrl = buildShareUrl(baseUrl, linkTeam.link.id, linkTeam.link.slug);
    const downloadUrl = buildDownloadUrl(downloadBaseUrl, linkTeam.link.slug);
    const qrCodeDataUrl = await QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#111827',
        light: '#ffffff',
      },
    });

    return {
      team_id: teamId,
      link_id: linkId,
      slug: linkTeam.link.slug,
      share_url: shareUrl,
      download_url: downloadUrl,
      qr_code: qrCodeDataUrl,
      expires_at: linkTeam.link.expires_at,
    };
  }

  /**
   * D5 — Lấy mã QR code chia sẻ link team dạng file ảnh PNG buffer.
   */
  async getTeamLinkQrBuffer(
    userId: number,
    teamId: number,
    linkId: number,
    baseUrl = resolveFrontendBaseUrl(),
  ): Promise<Buffer> {
    const team = await this.findTeamOrThrow(teamId);
    this.assertIsMember(team, userId);

    const linkTeam = await this.prisma.linkTeam.findUnique({
      where: {
        link_id_team_id: {
          link_id: linkId,
          team_id: teamId,
        },
      },
      include: {
        link: true,
      },
    });

    if (!linkTeam || linkTeam.link.status === LinkStatus.deleted) {
      throw new NotFoundException('Không tìm thấy link này trong danh sách chia sẻ của team');
    }

    const shareUrl = buildShareUrl(baseUrl, linkTeam.link.id, linkTeam.link.slug);
    return QRCode.toBuffer(shareUrl, {
      width: 320,
      margin: 2,
      type: 'png',
    });
  }

  /**
   * D5 — Quét QR / Nhập mã QR để tải trực tiếp file về máy tính.
   * Dành cho thành viên nhóm hoặc người dùng đã đăng nhập.
   */
  async downloadByQr(
    currentUser: AuthenticatedUser,
    dto: DownloadByQrDto,
  ): Promise<{
    filePath: string;
    originalName: string;
    mimeType: string;
    sizeBytes: bigint;
  }> {
    if (!this.linksService) {
      throw new BadRequestException('Dịch vụ tải file LinksService chưa sẵn sàng');
    }

    const { userId, slug } = this.parseQrContent(dto.qr_content);
    return this.linksService.downloadLink(userId, slug, currentUser, dto.password);
  }

  /**
   * Trích xuất userId và slug từ chuỗi quét được từ mã QR (hỗ trợ cả full URL lẫn relative slug).
   */
  parseQrContent(qrContent: string): { userId: string; slug: string } {
    if (!qrContent || typeof qrContent !== 'string') {
      throw new BadRequestException('Nội dung mã QR không được để trống');
    }

    let clean = qrContent.trim();

    // Nếu là full URL thì ưu tiên đọc query param ?path=... (link trang chia sẻ FE) hoặc pathname
    try {
      if (/^https?:\/\//i.test(clean)) {
        const url = new URL(clean);
        const queryPath = url.searchParams.get('path');
        clean = queryPath ? queryPath : url.pathname;
      } else if (clean.includes('?')) {
        const dummy = new URL(clean.startsWith('/') ? `https://xfile.local${clean}` : `https://xfile.local/${clean}`);
        const queryPath = dummy.searchParams.get('path');
        if (queryPath) {
          clean = queryPath;
        }
      }
    } catch {
      // Giữ nguyên clean nếu URL parse không thành công
    }

    // Giải mã URL-encoded nếu cần
    try {
      clean = decodeURIComponent(clean);
    } catch {
      // Giữ nguyên nếu chuỗi không phải URI encoded hợp lệ
    }

    // Bỏ hậu tố /download nếu có
    clean = clean.replace(/\/download\/?$/i, '');

    // Bỏ tiền tố /api/backend hoặc /links nếu quét từ URL proxy/API
    clean = clean.replace(/^\/?(api\/backend\/|links\/)/i, '');

    // Bỏ dấu / ở đầu
    clean = clean.replace(/^\/+/, '');

    // Khớp mẫu: <userId>/files/<slug> hoặc guess/files/<uuid>
    const match = clean.match(/^([^\/]+)\/files\/(.+)$/);
    if (!match) {
      throw new BadRequestException(
        'Nội dung mã QR không đúng định dạng. Cần chứa đường dẫn dạng <userId>/files/<slug> hoặc guess/files/<uuid>',
      );
    }

    return {
      userId: match[1],
      slug: match[2],
    };
  }

  private async findTeamOrThrow(teamId: number): Promise<TeamWithMembers> {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, deleted_at: null },
      include: {
        team_members: {
          include: {
            user: {
              select: { id: true, email: true, display_name: true, username: true },
            },
          },
          orderBy: { joined_at: 'asc' },
        },
        team_invitations: {
          where: { status: TeamInvitationStatus.pending },
          include: {
            invitee: {
              select: { id: true, email: true, display_name: true },
            },
          },
          orderBy: { created_at: 'desc' },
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

  private assertIsMember(team: TeamWithMembers, userId: number) {
    const member = team.team_members.find((m) => m.user_id === userId);
    if (!member) {
      throw new ForbiddenException('Bạn không phải là thành viên của team này');
    }
    return member;
  }

  private mapToResponse(team: TeamWithMembers): TeamResponseDto {
    const response: TeamResponseDto = {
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

    if (team.team_invitations && team.team_invitations.length > 0) {
      response.pending_invitations = team.team_invitations.map((invite) => ({
        id: invite.id,
        user_id: invite.invitee_id,
        email: invite.invitee.email,
        display_name: invite.invitee.display_name,
        role: invite.role,
        created_at: invite.created_at,
      }));
    }

    return response;
  }
}
