import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
  UnauthorizedException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';
import {
  buildEncodedSharePath,
  buildShareUrl,
  resolveFrontendBaseUrl,
} from '../common/share-url.util.js';
import { ShareNotificationService } from '../mail/share-notification.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { CreateLinkDto } from './dto/create-link.dto.js';
import { GuestLinkResponseDto } from './dto/guest-link-response.dto.js';
import { LinkAnalyticsResponseDto } from './dto/link-analytics-response.dto.js';
import { LinkResponseDto } from './dto/link-response.dto.js';
import { ExpiryMode, LinkAccessMode, LinkStatus, LinkAnalyticsEventType } from '../generated/prisma/enums.js';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard.js';

const SALT_ROUND = 10;
const MAX_GUEST_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB (B2 - Guest)

@Injectable()
export class LinksService {
  private readonly logger = new Logger(LinksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    @Optional()
    private readonly shareNotificationService?: ShareNotificationService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
  ) {}

  /**
   * Tạo link chia sẻ từ một file đã được upload trước đó (Mô hình 1 File - N Links)
   * Link Format: <userId>/files/<custom-link>
   */
  async createLink(
    userId: number,
    dto: CreateLinkDto,
    frontendBaseUrl?: string,
  ): Promise<LinkResponseDto> {
    if (!dto.file_id) {
      throw new BadRequestException('Vui lòng chỉ định file_id của file đã upload');
    }

    // 1. Kiểm tra file có tồn tại và thuộc sở hữu của người dùng đang đăng nhập không
    const file = await this.prisma.file.findFirst({
      where: {
        id: dto.file_id,
        owner_id: userId,
        deleted_at: null,
      },
    });

    if (!file) {
      throw new NotFoundException(
        'Không tìm thấy file hoặc bạn không có quyền tạo link cho file này. Vui lòng upload file trước.',
      );
    }

    // 2. Xử lý mật khẩu nếu access_mode là password
    let passwordHash: string | null = null;
    if (dto.access_mode === LinkAccessMode.password) {
      if (!dto.password || dto.password.trim().length === 0) {
        throw new BadRequestException('Vui lòng nhập mật khẩu khi chọn chế độ truy cập password');
      }
      passwordHash = await bcrypt.hash(dto.password, SALT_ROUND);
    }

    // 3. Chuẩn hóa format Slug: <userId>/files/<custom-slug>
    let slugPart: string;
    if (dto.custom_slug) {
      let cleaned = dto.custom_slug.trim();
      const prefix = `${userId}/files/`;
      if (cleaned.startsWith(prefix)) {
        cleaned = cleaned.slice(prefix.length);
      }
      slugPart = cleaned;
    } else {
      slugPart = await this.generateUniqueSlugPart(userId);
    }

    const fullSlug = `${userId}/files/${slugPart}`;

    // Kiểm tra slug đã tồn tại chưa
    const existing = await this.prisma.link.findUnique({
      where: { slug: fullSlug },
    });
    if (existing) {
      throw new ConflictException(`Link "${fullSlug}" đã tồn tại. Vui lòng chọn custom_slug khác.`);
    }

    // Kiểm tra người tạo link có quyền chia sẻ cho các team đã chọn không.
    // Chỉ được gắn link vào team mà mình là thành viên và team chưa bị xóa.
    if (dto.team_ids?.length) {
      const teamIds = [...new Set(dto.team_ids)];
      const memberships = await this.prisma.teamMember.findMany({
        where: {
          user_id: userId,
          team_id: { in: teamIds },
          team: { deleted_at: null },
        },
        select: { team_id: true },
      });

      const allowedTeamIds = new Set(memberships.map((member) => member.team_id));
      const invalidTeamIds = teamIds.filter((teamId) => !allowedTeamIds.has(teamId));

      if (invalidTeamIds.length > 0) {
        throw new ForbiddenException(
          `Bạn không phải thành viên của team có ID: ${invalidTeamIds.join(', ')}`,
        );
      }

      dto.team_ids = teamIds;
    }

    // 4. Xử lý chế độ hết hạn (ExpiryMode) và giới hạn tải tuân thủ nghiêm ngặt ràng buộc DB:
    // - time: bắt buộc expires_at hợp lệ, max_access_count PHẢI LÀ NULL
    // - access_count: bắt buộc max_access_count > 0, expires_at PHẢI LÀ NULL
    // - none: cả expires_at và max_access_count ĐỀU PHẢI LÀ NULL
    let expiryMode = dto.expiry_mode ?? ExpiryMode.none;
    let expiresAt: Date | null = null;
    let maxAccessCount: number | null = null;

    if (expiryMode === ExpiryMode.time) {
      if (!dto.expires_at) {
        throw new BadRequestException('Vui lòng chọn thời gian hết hạn (expires_at) khi chọn chế độ time');
      }
      expiresAt = new Date(dto.expires_at);
      if (Number.isNaN(expiresAt.getTime())) {
        throw new BadRequestException('expires_at phải là định dạng thời gian hợp lệ');
      }
      if (expiresAt <= new Date()) {
        throw new BadRequestException('Thời gian hết hạn expires_at phải ở tương lai');
      }
      maxAccessCount = null;
    } else if (expiryMode === ExpiryMode.access_count) {
      if (!dto.max_access_count || dto.max_access_count <= 0) {
        throw new BadRequestException('Vui lòng nhập số lần tải tối đa (max_access_count > 0) khi chọn chế độ access_count');
      }
      maxAccessCount = dto.max_access_count;
      expiresAt = null;
    } else {
      // expiryMode === ExpiryMode.none
      // Nếu client gửi kèm max_access_count hoặc expires_at (ví dụ do form mẫu Swagger):
      if (dto.max_access_count && !dto.expires_at) {
        expiryMode = ExpiryMode.access_count;
        maxAccessCount = dto.max_access_count;
        expiresAt = null;
      } else if (dto.expires_at && !dto.max_access_count) {
        const d = new Date(dto.expires_at);
        if (!Number.isNaN(d.getTime()) && d > new Date()) {
          expiryMode = ExpiryMode.time;
          expiresAt = d;
          maxAccessCount = null;
        } else {
          expiresAt = null;
          maxAccessCount = null;
        }
      } else {
        expiresAt = null;
        maxAccessCount = null;
      }
    }

    const normalizedAllowedEmails = dto.allowed_emails?.length
      ? [
          ...new Set(
            dto.allowed_emails
              .map((email) => email.toLowerCase().trim())
              .filter(Boolean),
          ),
        ]
      : [];

    // 5. Lưu Link kèm danh sách nhóm (link_teams) và danh sách email (link_email_allowlist)
    const createdLink = await this.prisma.$transaction(async (tx) => {
      return tx.link.create({
        data: {
          file_id: file.id,
          slug: fullSlug,
          title: dto.title?.trim() || file.original_name,
          access_mode: dto.access_mode ?? LinkAccessMode.public,
          password_hash: passwordHash,
          status: LinkStatus.active,
          expiry_mode: expiryMode,
          expires_at: expiresAt,
          max_access_count: maxAccessCount,
          link_teams: dto.team_ids?.length
            ? {
                create: dto.team_ids.map((teamId) => ({ team_id: teamId })),
              }
            : undefined,
          link_email_allowlist: normalizedAllowedEmails.length
            ? {
                create: normalizedAllowedEmails.map((email) => ({
                  email,
                })),
              }
            : undefined,
        },
        include: {
          file: true,
          link_teams: {
            include: {
              team: {
                select: { id: true, name: true },
              },
            },
          },
          link_email_allowlist: {
            select: { email: true },
          },
        },
      });
    });

    const baseUrl = frontendBaseUrl ?? resolveFrontendBaseUrl();
    const shareUrl = buildShareUrl(baseUrl, createdLink.id, createdLink.slug);

    await this.notifyRecipientsForNewLink({
      linkId: createdLink.id,
      sharerId: userId,
      teamIds: dto.team_ids ?? [],
      teamNames: createdLink.link_teams
        ?.map((lt: any) => lt.team?.name)
        .filter((name: unknown): name is string => typeof name === 'string' && Boolean(name)),
      allowedEmails: normalizedAllowedEmails,
      fileName: createdLink.title || createdLink.file.original_name,
      fileSizeBytes: createdLink.file.size_bytes,
      shareUrl,
      accessMode: createdLink.access_mode,
      expiresAt: createdLink.expires_at,
      maxAccessCount: createdLink.max_access_count,
    });

    return this.mapToResponse(createdLink, baseUrl);
  }

  /**
   * B2 — Upload file cho khách vãng lai (Guest): Tối đa 50MB, tự động xóa sau 24h
   * Format link: guess/files/<uuid>
   */
  async createGuestLink(
    file: Express.Multer.File,
    frontendBaseUrl?: string,
  ): Promise<GuestLinkResponseDto> {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn file để upload');
    }

    // 1. Kiểm tra giới hạn 50MB
    if (file.size > MAX_GUEST_FILE_SIZE_BYTES) {
      await this.storageService.deleteTempFile(file.path);
      throw new PayloadTooLargeException(
        'Dung lượng file cho khách vượt quá giới hạn cho phép (tối đa 50MB)',
      );
    }

    // Khắc phục font tiếng Việt (UTF-8)
    const originalName = this.storageService.fixFilenameEncoding(file.originalname);

    // 2. Chuyển file sang thư mục uploads/guest/<uuid>/<tên-file>
    let storageKey: string | null = null;
    try {
      const moved = await this.storageService.moveTempToStorage(
        file.path,
        'guest',
        originalName,
      );
      storageKey = moved.storageKey;
    } catch (moveError: any) {
      await this.storageService.deleteTempFile(file.path);
      this.logger.error(`Lỗi khi lưu trữ file khách: ${moveError?.message}`, moveError?.stack);
      throw new InternalServerErrorException('Lỗi hệ thống khi lưu trữ file');
    }

    // 3. Tự sinh link dạng: guess/files/<uuid> có hạn 24 giờ
    const guestUuid = crypto.randomUUID();
    const slug = `guess/files/${guestUuid}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 giờ sau

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const dbFile = await tx.file.create({
          data: {
            owner_id: null, // Khách không có user account
            original_name: originalName,
            size_bytes: BigInt(file.size),
            mime_type: file.mimetype || 'application/octet-stream',
            storage_key: storageKey!,
          },
        });

        const dbLink = await tx.link.create({
          data: {
            file_id: dbFile.id,
            slug,
            title: originalName,
            access_mode: LinkAccessMode.public,
            status: LinkStatus.active,
            expiry_mode: ExpiryMode.time,
            expires_at: expiresAt,
          },
          include: {
            file: true,
          },
        });

        return dbLink;
      });

      const baseUrl = frontendBaseUrl ?? resolveFrontendBaseUrl();
      return {
        message: 'Upload file thành công! Bạn có thể copy link chia sẻ dưới đây.',
        share_path: buildEncodedSharePath(result.slug),
        share_url: buildShareUrl(baseUrl, guestUuid, result.slug),
        slug: result.slug,
        expires_at: result.expires_at!,
        expires_in: '24 hours',
        max_file_size: '50MB',
        file: {
          id: result.file.id,
          original_name: result.file.original_name,
          size_bytes: result.file.size_bytes.toString(),
          mime_type: result.file.mime_type,
          created_at: result.file.created_at,
        },
      };
    } catch (dbError: any) {
      if (storageKey) {
        await this.storageService.deleteFile(storageKey);
      }
      this.logger.error(`Lỗi khi tạo link khách trong DB: ${dbError?.message}`, dbError?.stack);
      throw dbError;
    }
  }

  /**
   * Lấy danh sách link do người dùng hiện tại tạo ra
   */
  async getMyLinks(
    userId: number,
    frontendBaseUrl?: string,
  ): Promise<LinkResponseDto[]> {
    const links = await this.prisma.link.findMany({
      where: {
        file: {
          owner_id: userId,
          deleted_at: null,
        },
        status: {
          not: LinkStatus.deleted,
        },
      },
      include: {
        file: true,
        link_teams: {
          include: {
            team: {
              select: { id: true, name: true },
            },
          },
        },
        link_email_allowlist: {
          select: { email: true },
        },
      },
      orderBy: {
        created_at: 'desc',
      },
    });

    const linkIds = links.map((link) => link.id);
    const eventCounts = linkIds.length
      ? await this.prisma.linkAnalyticsEvent.groupBy({
          by: ['link_id', 'event_type'],
          where: { link_id: { in: linkIds } },
          _count: { _all: true },
        })
      : [];
    const viewCounts = new Map<number, number>();
    for (const row of eventCounts) {
      if (row.event_type === LinkAnalyticsEventType.view) {
        viewCounts.set(row.link_id, row._count._all);
      }
    }

    const baseUrl = frontendBaseUrl ?? resolveFrontendBaseUrl();
    return links.map((link) =>
      this.mapToResponse({ ...link, view_count: viewCounts.get(link.id) ?? 0 }, baseUrl),
    );
  }

  async getMyLinkAnalytics(
    userId: number,
    linkId: number,
    days: number,
  ): Promise<LinkAnalyticsResponseDto> {
    if (![7, 30, 90].includes(days)) {
      throw new BadRequestException('days chỉ được phép là 7, 30 hoặc 90');
    }

    const link = await this.prisma.link.findFirst({
      where: {
        id: linkId,
        status: { not: LinkStatus.deleted },
        file: { owner_id: userId, deleted_at: null },
      },
      select: {
        id: true,
        slug: true,
        title: true,
        download_count: true,
        file: { select: { id: true, original_name: true } },
      },
    });
    if (!link) {
      throw new NotFoundException('Không tìm thấy link chia sẻ hoặc bạn không có quyền xem thống kê');
    }

    const fileLinks = await this.prisma.link.findMany({
      where: { file_id: link.file.id, status: { not: LinkStatus.deleted } },
      select: { id: true, download_count: true },
    });
    const end = new Date();
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
    start.setUTCDate(start.getUTCDate() - days + 1);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);

    type AggregateRow = {
      view_count: bigint;
      download_count: bigint;
      unique_visitors: bigint;
      last_accessed_at: Date | null;
    };
    type DailyRow = {
      date: string;
      view_count: bigint;
      download_count: bigint;
    };

    const [allTimeRows, periodRows, dailyRows, recentEvents] = await Promise.all([
      this.prisma.$queryRaw<AggregateRow[]>`
        SELECT
          COUNT(*) FILTER (WHERE event_type = 'view')::bigint AS view_count,
          COUNT(*) FILTER (WHERE event_type = 'download')::bigint AS download_count,
          COUNT(DISTINCT visitor_hash)::bigint AS unique_visitors,
          MAX(created_at) AS last_accessed_at
        FROM link_analytics_events
        WHERE link_id IN (
          SELECT id FROM links
          WHERE file_id = ${link.file.id} AND status <> 'deleted'
        )
      `,
      this.prisma.$queryRaw<AggregateRow[]>`
        SELECT
          COUNT(*) FILTER (WHERE event_type = 'view')::bigint AS view_count,
          COUNT(*) FILTER (WHERE event_type = 'download')::bigint AS download_count,
          COUNT(DISTINCT visitor_hash)::bigint AS unique_visitors,
          MAX(created_at) AS last_accessed_at
        FROM link_analytics_events
        WHERE link_id IN (
          SELECT id FROM links
          WHERE file_id = ${link.file.id} AND status <> 'deleted'
        )
          AND created_at >= ${start}
          AND created_at <= ${end}
      `,
      this.prisma.$queryRaw<DailyRow[]>`
        SELECT
          TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
          COUNT(*) FILTER (WHERE event_type = 'view')::bigint AS view_count,
          COUNT(*) FILTER (WHERE event_type = 'download')::bigint AS download_count
        FROM link_analytics_events
        WHERE link_id IN (
          SELECT id FROM links
          WHERE file_id = ${link.file.id} AND status <> 'deleted'
        )
          AND created_at >= ${start}
          AND created_at <= ${end}
        GROUP BY DATE_TRUNC('day', created_at AT TIME ZONE 'UTC')
        ORDER BY DATE_TRUNC('day', created_at AT TIME ZONE 'UTC')
      `,
      this.prisma.linkAnalyticsEvent.findMany({
        where: {
          link: { file_id: link.file.id, status: { not: LinkStatus.deleted } },
        },
        orderBy: { created_at: 'desc' },
        take: 20,
        select: { event_type: true, created_at: true },
      }),
    ]);

    const allTime = allTimeRows[0];
    const period = periodRows[0];
    const dailyByDate = new Map(
      dailyRows.map((row) => [
        row.date,
        { view_count: Number(row.view_count), download_count: Number(row.download_count) },
      ]),
    );
    const daily = Array.from({ length: days }, (_, index) => {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + index);
      const key = date.toISOString().slice(0, 10);
      return {
        date: key,
        view_count: dailyByDate.get(key)?.view_count ?? 0,
        download_count: dailyByDate.get(key)?.download_count ?? 0,
      };
    });

    return {
      file_id: link.file.id,
      file: {
        id: link.file.id,
        name: link.file.original_name,
        title: link.title,
        share_path: buildEncodedSharePath(link.slug),
      },
      period: { days, from: startDate, to: endDate },
      totals: {
        view_count: Number(period?.view_count ?? 0),
        download_count: Number(period?.download_count ?? 0),
        unique_visitors: Number(period?.unique_visitors ?? 0),
        last_accessed_at: period?.last_accessed_at ?? null,
      },
      all_time: {
        view_count: Number(allTime?.view_count ?? 0),
        download_count: fileLinks.reduce((total, item) => total + item.download_count, 0),
        unique_visitors: Number(allTime?.unique_visitors ?? 0),
        last_accessed_at: allTime?.last_accessed_at ?? null,
      },
      daily,
      recent_activity: recentEvents.map((event) => ({
        event_type: event.event_type,
        occurred_at: event.created_at,
      })),
    };
  }

  /**
   * Lấy chi tiết link do người dùng sở hữu (theo ID hoặc theo chuỗi slug)
   */
  async getMyLinkDetail(
    userId: number,
    idOrSlug: string | number,
    frontendBaseUrl?: string,
  ): Promise<LinkResponseDto> {
    const isNumericId = typeof idOrSlug === 'number' || /^\d+$/.test(String(idOrSlug).trim());
    const whereCondition = isNumericId
      ? { id: Number(idOrSlug) }
      : { slug: String(idOrSlug).trim() };

    const link = await this.prisma.link.findFirst({
      where: {
        ...whereCondition,
        status: { not: LinkStatus.deleted },
        file: {
          owner_id: userId,
          deleted_at: null,
        },
      },
      include: {
        file: true,
        link_teams: {
          include: {
            team: {
              select: { id: true, name: true },
            },
          },
        },
        link_email_allowlist: {
          select: { email: true },
        },
      },
    });

    if (!link) {
      throw new NotFoundException('Không tìm thấy link chia sẻ hoặc link đã bị xóa');
    }

    return this.mapToResponse(link, frontendBaseUrl ?? resolveFrontendBaseUrl());
  }

  /**
   * Lấy thông tin link công khai theo format: <userId>/files/<slug> hoặc guess/files/<uuid>
   */
  async getPublicLink(
    userIdParam: number | string,
    slugParam: string,
    currentUser?: AuthenticatedUser,
    visitorId?: string,
    frontendBaseUrl?: string,
  ): Promise<LinkResponseDto> {
    const isGuest =
      String(userIdParam).toLowerCase() === 'guess' ||
      String(userIdParam).toLowerCase() === 'guest';

    let cleanSlug = slugParam.trim().replace(/^(guess|guest)\/files\//i, '').replace(/^\//, '');
    if (!isGuest && cleanSlug.startsWith(`${userIdParam}/files/`)) {
      cleanSlug = cleanSlug.slice(`${userIdParam}/files/`.length);
    }

    const whereSlugConditions = isGuest
      ? [
          { slug: `guess/files/${cleanSlug}` },
          { slug: `guest/files/${cleanSlug}` },
        ]
      : [{ slug: `${userIdParam}/files/${cleanSlug}` }];

    const link = await this.prisma.link.findFirst({
      where: {
        OR: whereSlugConditions,
        status: { not: LinkStatus.deleted },
        file: { deleted_at: null },
      },
      include: {
        file: true,
        link_teams: {
          include: {
            team: {
              select: { id: true, name: true },
            },
          },
        },
        link_email_allowlist: {
          select: { email: true },
        },
      },
    });

    if (!link) {
      throw new NotFoundException('Không tìm thấy link chia sẻ');
    }

    // Kiểm tra điều kiện hết hạn
    if (link.status === LinkStatus.disabled) {
      throw new ForbiddenException('Link chia sẻ đã bị vô hiệu hóa');
    }

    if (link.expires_at && new Date() > new Date(link.expires_at)) {
      // Nếu là file của khách đã quá 24h, tự động dọn dẹp file và DB
      if (link.file.owner_id === null) {
        await this.storageService.deleteFile(link.file.storage_key);
        await this.prisma.link.delete({ where: { id: link.id } }).catch(() => undefined);
        await this.prisma.file.delete({ where: { id: link.file_id } }).catch(() => undefined);
      }
      throw new ForbiddenException(
        link.file.owner_id === null
          ? 'Link chia sẻ của khách đã hết hạn sau 24h và đã bị xóa khỏi hệ thống'
          : 'Link chia sẻ đã hết hạn sử dụng (giới hạn thời gian tải)',
      );
    }

    const isOwner =
      currentUser !== undefined &&
      link.file.owner_id !== null &&
      currentUser.id === link.file.owner_id;

    // Chủ file được truy cập và tải không giới hạn dù link đã đạt giới hạn lượt tải
    if (!isOwner && link.max_access_count !== null && link.download_count >= link.max_access_count) {
      throw new ForbiddenException(
        `Link chia sẻ đã đạt giới hạn tối đa ${link.max_access_count} lần tải`,
      );
    }

    if (!isOwner) {
      await this.recordAnalyticsEvent(link.id, LinkAnalyticsEventType.view, visitorId);
    }

    return this.mapToResponse(link, frontendBaseUrl ?? resolveFrontendBaseUrl());
  }

  /**
   * Tải file theo link: kiểm tra điều kiện quyền truy cập (Guest, Nhóm, Email, Mật khẩu, Thời hạn, K lần tải)
   */
  async downloadLink(
    userIdParam: number | string,
    slugParam: string,
    currentUser?: AuthenticatedUser,
    password?: string,
    visitorId?: string,
  ): Promise<{
    filePath: string;
    originalName: string;
    mimeType: string;
    sizeBytes: bigint;
  }> {
    const isGuest =
      String(userIdParam).toLowerCase() === 'guess' ||
      String(userIdParam).toLowerCase() === 'guest';

    let cleanSlug = slugParam.trim().replace(/^(guess|guest)\/files\//i, '').replace(/^\//, '');
    if (!isGuest && cleanSlug.startsWith(`${userIdParam}/files/`)) {
      cleanSlug = cleanSlug.slice(`${userIdParam}/files/`.length);
    }

    const whereSlugConditions = isGuest
      ? [
          { slug: `guess/files/${cleanSlug}` },
          { slug: `guest/files/${cleanSlug}` },
        ]
      : [{ slug: `${userIdParam}/files/${cleanSlug}` }];

    const link = await this.prisma.link.findFirst({
      where: {
        OR: whereSlugConditions,
        status: { not: LinkStatus.deleted },
        file: { deleted_at: null },
      },
      include: {
        file: true,
        link_teams: true,
        link_email_allowlist: true,
      },
    });

    if (!link) {
      throw new NotFoundException('Không tìm thấy link chia sẻ');
    }

    if (link.status === LinkStatus.disabled) {
      throw new ForbiddenException('Link chia sẻ đã bị vô hiệu hóa');
    }

    // 1. Kiểm tra giới hạn thời gian (Expires At - đặc biệt là 24h của khách)
    if (link.expires_at && new Date() > new Date(link.expires_at)) {
      if (link.file.owner_id === null) {
        await this.storageService.deleteFile(link.file.storage_key);
        await this.prisma.link.delete({ where: { id: link.id } }).catch(() => undefined);
        await this.prisma.file.delete({ where: { id: link.file_id } }).catch(() => undefined);
      }
      throw new ForbiddenException(
        link.file.owner_id === null
          ? 'Link chia sẻ của khách đã hết hạn tải sau 24h và đã bị xóa khỏi hệ thống'
          : 'Link chia sẻ đã hết hạn tải (giới hạn thời gian tải)',
      );
    }

    const isOwner =
      currentUser !== undefined &&
      link.file.owner_id !== null &&
      currentUser.id === link.file.owner_id;

    // 2. Kiểm tra giới hạn K lần tải (Max Access / Download Count) - Chủ file không bị giới hạn
    if (!isOwner && link.max_access_count !== null && link.download_count >= link.max_access_count) {
      throw new ForbiddenException(
        `Link chia sẻ đã đạt giới hạn tải tối đa (${link.max_access_count} lần)`,
      );
    }

    // 3. Kiểm tra mật khẩu nếu link yêu cầu password
    if (link.access_mode === LinkAccessMode.password) {
      if (!password) {
        throw new UnauthorizedException('Link này yêu cầu mật khẩu để tải file');
      }
      const isMatch = await bcrypt.compare(password, link.password_hash ?? '');
      if (!isMatch) {
        throw new UnauthorizedException('Mật khẩu tải file không chính xác');
      }
    }

    // 4. Kiểm tra phân quyền: Nhóm & Từng người (Team & Email Allowlist) - Chỉ áp dụng cho user link
    if (!isOwner && link.file.owner_id !== null) {
      const hasTeamRestrictions = link.link_teams.length > 0;
      const hasEmailRestrictions = link.link_email_allowlist.length > 0;

      if (hasTeamRestrictions || hasEmailRestrictions || link.access_mode === LinkAccessMode.private) {
        if (!currentUser) {
          throw new UnauthorizedException(
            'Link này chỉ dành cho nhóm hoặc người được cấp quyền. Vui lòng đăng nhập.',
          );
        }

        let isAllowed = false;

        // Kiểm tra quyền theo nhóm (Team)
        if (hasTeamRestrictions) {
          const allowedTeamIds = link.link_teams.map((t) => t.team_id);
          const membership = await this.prisma.teamMember.findFirst({
            where: {
              user_id: currentUser.id,
              team_id: { in: allowedTeamIds },
              // Chỉ thành viên của team chưa bị xóa mới được cấp quyền tải.
              // Xóa team là xóa mềm nên phải lọc deleted_at ngay tại đây.
              team: { deleted_at: null },
            },
          });
          if (membership) {
            isAllowed = true;
          }
        }

        // Kiểm tra quyền theo email cá nhân
        if (!isAllowed && hasEmailRestrictions) {
          const allowedEmails = link.link_email_allowlist.map((e) => e.email.toLowerCase());
          if (allowedEmails.includes(currentUser.email.toLowerCase())) {
            isAllowed = true;
          }
        }

        if (!isAllowed) {
          throw new ForbiddenException(
            'Bạn không thuộc nhóm hoặc danh sách được cấp quyền tải file từ link này',
          );
        }
      }
    }

    // 5. Kiểm tra file vật lý trên đĩa
    const filePath = this.storageService.resolveAbsolutePath(link.file.storage_key);
    if (!this.storageService.fileExists(link.file.storage_key)) {
      throw new NotFoundException('File vật lý không còn tồn tại trên máy chủ');
    }

    // 6. Tăng download_count và access_count (lượt tải của chủ file không tính vào giới hạn lượt tải)
    if (!isOwner) {
      await this.prisma.$transaction([
        this.prisma.link.update({
          where: { id: link.id },
          data: {
            download_count: { increment: 1 },
            access_count: { increment: 1 },
          },
        }),
        this.prisma.linkAnalyticsEvent.create({
          data: {
            link_id: link.id,
            event_type: LinkAnalyticsEventType.download,
            visitor_hash: this.hashVisitorId(visitorId),
          },
        }),
      ]);
    }

    return {
      filePath,
      originalName: link.file.original_name,
      mimeType: link.file.mime_type,
      sizeBytes: link.file.size_bytes,
    };
  }

  /**
   * Xóa một link chia sẻ (Không xóa file vật lý vì mô hình 1 File - N Links)
   */
  async deleteLink(
    userId: number,
    idOrSlug: string | number,
  ): Promise<{ message: string }> {
    const isNumericId = typeof idOrSlug === 'number' || /^\d+$/.test(String(idOrSlug).trim());
    const whereCondition = isNumericId
      ? { id: Number(idOrSlug) }
      : { slug: String(idOrSlug).trim() };

    const link = await this.prisma.link.findFirst({
      where: {
        ...whereCondition,
        file: {
          owner_id: userId,
        },
      },
    });

    if (!link) {
      throw new NotFoundException('Không tìm thấy link chia sẻ hoặc link đã bị xóa');
    }

    // Xóa link trong DB (Prisma cascade sẽ tự xóa link_teams và link_email_allowlist)
    await this.prisma.link.delete({
      where: { id: link.id },
    });

    return { message: 'Đã xóa link chia sẻ thành công' };
  }

  /**
   * Dọn dẹp tất cả file của khách (guest) đã hết hạn.
   *
   * Trả về số file đã xóa THÀNH CÔNG, không phải số bản ghi tìm thấy.
   *
   * Thứ tự xóa: DB trước, file trên đĩa sau.
   * - Nếu xóa file trước mà xóa DB lỗi, ta còn bản ghi trỏ tới file đã mất
   *   -> người dùng bấm link sẽ nhận lỗi 500.
   * - Nếu xóa DB xong mà xóa file lỗi, chỉ còn file rác vô hình trên đĩa,
   *   không ảnh hưởng người dùng.
   */
  async cleanupExpiredGuestFiles(): Promise<number> {
    const expiredLinks = await this.prisma.link.findMany({
      where: {
        file: {
          owner_id: null,
        },
        expires_at: {
          lt: new Date(),
        },
      },
      include: {
        file: true,
      },
    });

    let deletedCount = 0;

    for (const link of expiredLinks) {
      try {
        await this.prisma.link.delete({ where: { id: link.id } });
        await this.prisma.file.delete({ where: { id: link.file_id } });
        await this.storageService.deleteFile(link.file.storage_key);
        deletedCount++;
      } catch (err: any) {
        this.logger.warn(
          `Lỗi khi dọn dẹp file guest hết hạn ${link.slug}: ${err?.message}`,
        );
      }
    }

    return deletedCount;
  }

  /**
   * Sinh chuỗi ngẫu nhiên 8 ký tự cho slug
   */
  private async generateUniqueSlugPart(userId: number): Promise<string> {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const slugLength = 8;

    for (let attempt = 0; attempt < 5; attempt++) {
      let slugPart = '';
      const randomBytes = crypto.randomBytes(slugLength);
      for (let i = 0; i < slugLength; i++) {
        slugPart += chars[randomBytes[i] % chars.length];
      }

      const fullSlug = `${userId}/files/${slugPart}`;
      const existing = await this.prisma.link.findUnique({
        where: { slug: fullSlug },
        select: { id: true },
      });

      if (!existing) {
        return slugPart;
      }
    }

    return crypto.randomBytes(6).toString('base64url');
  }

  private async notifyRecipientsForNewLink(input: {
    linkId: number;
    sharerId: number;
    teamIds: number[];
    teamNames?: string[];
    allowedEmails: string[];
    fileName: string;
    fileSizeBytes?: bigint;
    shareUrl: string;
    accessMode: LinkAccessMode;
    expiresAt: Date | null;
    maxAccessCount: number | null;
  }): Promise<void> {
    if (!this.shareNotificationService && !this.notificationsService) {
      return;
    }

    const recipients = new Set<string>(
      input.allowedEmails.map((email) => email.trim().toLowerCase()).filter(Boolean),
    );
    const teamRecipientUserIds = new Set<number>();

    if (input.teamIds.length > 0) {
      const teamMembers = await this.prisma.teamMember.findMany({
        where: {
          team_id: { in: input.teamIds },
          team: { deleted_at: null },
          user: { deleted_at: null, status: 'active' },
        },
        select: {
          user_id: true,
          user: {
            select: { email: true },
          },
        },
      });

      for (const member of teamMembers) {
        if (member.user_id !== input.sharerId) {
          teamRecipientUserIds.add(member.user_id);
          if (member.user?.email) {
            recipients.add(member.user.email.trim().toLowerCase());
          }
        }
      }
    }

    const directRecipientUserIds = new Set<number>();
    if (
      this.notificationsService &&
      input.allowedEmails.length > 0 &&
      typeof this.prisma.user?.findMany === 'function'
    ) {
      const matchedUsers = await this.prisma.user.findMany({
        where: {
          email: { in: input.allowedEmails },
          deleted_at: null,
          status: 'active',
        },
        select: { id: true },
      });
      for (const matched of matchedUsers) {
        if (matched.id !== input.sharerId && !teamRecipientUserIds.has(matched.id)) {
          directRecipientUserIds.add(matched.id);
        }
      }
    }

    if (
      recipients.size === 0 &&
      teamRecipientUserIds.size === 0 &&
      directRecipientUserIds.size === 0
    ) {
      return;
    }

    const sharer =
      typeof this.prisma.user?.findUnique === 'function'
        ? await this.prisma.user.findUnique({
            where: { id: input.sharerId },
            select: { display_name: true, email: true, username: true },
          })
        : null;
    const sharerName = sharer?.display_name || sharer?.username || 'Một thành viên xFile';

    if (this.shareNotificationService && recipients.size > 0) {
      await this.shareNotificationService.sendFileSharedNotification({
        recipientEmails: [...recipients],
        sharerName,
        sharerEmail: sharer?.email,
        fileName: input.fileName,
        fileSizeBytes: input.fileSizeBytes,
        shareUrl: input.shareUrl,
        teamNames: input.teamNames,
        accessMode: input.accessMode,
        expiresAt: input.expiresAt,
        maxAccessCount: input.maxAccessCount,
      });
    }

    if (this.notificationsService) {
      if (teamRecipientUserIds.size > 0) {
        await this.notificationsService.createFileSharedNotifications({
          recipientUserIds: [...teamRecipientUserIds],
          sharerName,
          fileName: input.fileName,
          linkId: input.linkId,
          shareUrl: input.shareUrl,
          teamId: input.teamIds.length === 1 ? input.teamIds[0] : undefined,
          teamNames: input.teamNames,
        });
      }
      if (directRecipientUserIds.size > 0) {
        await this.notificationsService.createFileSharedNotifications({
          recipientUserIds: [...directRecipientUserIds],
          sharerName,
          fileName: input.fileName,
          linkId: input.linkId,
          shareUrl: input.shareUrl,
        });
      }
    }
  }

  /**
   * Map dữ liệu Prisma entity sang Response DTO
   */
  private mapToResponse(link: any, frontendBaseUrl?: string): LinkResponseDto {
    const baseUrl = frontendBaseUrl ?? resolveFrontendBaseUrl();
    return {
      id: link.id,
      slug: link.slug,
      title: link.title,
      access_mode: link.access_mode,
      status: link.status,
      expiry_mode: link.expiry_mode,
      expires_at: link.expires_at,
      max_access_count: link.max_access_count,
      share_path: buildEncodedSharePath(link.slug),
      share_url: buildShareUrl(baseUrl, link.id, link.slug),
      access_count: link.access_count,
      download_count: link.download_count,
      view_count: link.view_count ?? 0,
      teams: link.link_teams?.map((lt: any) =>
        lt.team
          ? { id: lt.team.id, name: lt.team.name }
          : { id: lt.team_id, name: '' },
      ),
      allowed_emails: link.link_email_allowlist?.map((e: any) => e.email),
      created_at: link.created_at,
      file: {
        id: link.file.id,
        original_name: link.file.original_name,
        size_bytes: link.file.size_bytes.toString(),
        mime_type: link.file.mime_type,
        created_at: link.file.created_at,
      },
    };
  }

  private async recordAnalyticsEvent(
    linkId: number,
    eventType: LinkAnalyticsEventType,
    visitorId?: string,
  ): Promise<void> {
    await this.prisma.linkAnalyticsEvent.create({
      data: {
        link_id: linkId,
        event_type: eventType,
        visitor_hash: this.hashVisitorId(visitorId),
      },
    });
  }

  private hashVisitorId(visitorId?: string): string {
    const id =
      visitorId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId)
        ? visitorId
        : crypto.randomUUID();
    return crypto.createHash('sha256').update(id).digest('hex');
  }
}
