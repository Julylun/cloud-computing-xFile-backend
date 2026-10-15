import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { CreateLinkDto } from './dto/create-link.dto.js';
import { LinkResponseDto } from './dto/link-response.dto.js';
import { LinkAccessMode } from '../generated/prisma/enums.js';

const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB (B1 - P1)
const SALT_ROUND = 10;

@Injectable()
export class LinksService {
  private readonly logger = new Logger(LinksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  /**
   * B1 — Tạo link chia sẻ (Public / Private) với file tối đa 500MB
   */
  async createLink(
    userId: number,
    file: Express.Multer.File,
    dto: CreateLinkDto,
  ): Promise<LinkResponseDto> {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn file để upload');
    }

    // 1. Kiểm tra giới hạn 500MB
    if (file.size > MAX_FILE_SIZE_BYTES) {
      await this.storageService.deleteTempFile(file.path);
      throw new PayloadTooLargeException('Dung lượng file vượt quá giới hạn cho phép (tối đa 500MB)');
    }

    // 2. Xử lý mật khẩu nếu access_mode là password
    let passwordHash: string | null = null;
    if (dto.access_mode === LinkAccessMode.password) {
      if (!dto.password || dto.password.trim().length === 0) {
        await this.storageService.deleteTempFile(file.path);
        throw new BadRequestException('Vui lòng nhập mật khẩu khi chọn chế độ truy cập password');
      }
      passwordHash = await bcrypt.hash(dto.password, SALT_ROUND);
    }

    // 3. Xử lý Slug
    let slug: string;
    if (dto.custom_slug) {
      slug = dto.custom_slug.trim();
      const existing = await this.prisma.link.findUnique({
        where: { slug },
      });
      if (existing) {
        await this.storageService.deleteTempFile(file.path);
        throw new ConflictException(`Slug "${slug}" đã được sử dụng. Vui lòng chọn slug khác.`);
      }
    } else {
      slug = await this.generateUniqueSlug();
    }

    // 4. Lưu file từ thư mục tạm sang thư mục lưu trữ chính thức
    let storageKey: string | null = null;
    try {
      const moved = await this.storageService.moveTempToStorage(
        file.path,
        userId,
        file.originalname,
      );
      storageKey = moved.storageKey;
    } catch (moveError: any) {
      await this.storageService.deleteTempFile(file.path);
      this.logger.error(`Lỗi khi di chuyển file: ${moveError?.message}`, moveError?.stack);
      throw new InternalServerErrorException('Lỗi hệ thống khi lưu trữ file');
    }

    // 5. Ghi dữ liệu vào database bằng Transaction
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        // Tạo File record
        const dbFile = await tx.file.create({
          data: {
            owner_id: userId,
            original_name: file.originalname,
            size_bytes: BigInt(file.size),
            mime_type: file.mimetype || 'application/octet-stream',
            storage_key: storageKey!,
          },
        });

        // Cập nhật tổng dung lượng đã dùng của user
        await tx.user.update({
          where: { id: userId },
          data: {
            storage_used_bytes: {
              increment: BigInt(file.size),
            },
          },
        });

        // Tạo Link record
        const dbLink = await tx.link.create({
          data: {
            file_id: dbFile.id,
            slug,
            title: dto.title?.trim() || file.originalname,
            access_mode: dto.access_mode ?? LinkAccessMode.public,
            password_hash: passwordHash,
            status: 'active',
          },
          include: {
            file: true,
          },
        });

        return dbLink;
      });

      return this.mapToResponse(created);
    } catch (dbError: any) {
      // Nếu ghi DB lỗi, lập tức dọn dẹp file vật lý trên đĩa để không để lại file rác
      if (storageKey) {
        await this.storageService.deleteFile(storageKey);
      }
      this.logger.error(`Lỗi khi tạo link trong DB: ${dbError?.message}`, dbError?.stack);
      throw dbError;
    }
  }

  /**
   * Lấy danh sách link của người dùng hiện tại
   */
  async getMyLinks(userId: number): Promise<LinkResponseDto[]> {
    const links = await this.prisma.link.findMany({
      where: {
        file: {
          owner_id: userId,
          deleted_at: null,
        },
        status: {
          not: 'deleted',
        },
      },
      include: {
        file: true,
      },
      orderBy: {
        created_at: 'desc',
      },
    });

    return links.map((link) => this.mapToResponse(link));
  }

  /**
   * Xem chi tiết 1 link của người dùng (hỗ trợ cả ID số và Slug chuỗi)
   */
  async getLinkDetail(
    userId: number,
    idOrSlug: string | number,
  ): Promise<LinkResponseDto> {
    const isNumericId = typeof idOrSlug === 'number' || /^\d+$/.test(String(idOrSlug).trim());
    const whereCondition = isNumericId
      ? { id: Number(idOrSlug) }
      : { slug: String(idOrSlug).trim() };

    const link = await this.prisma.link.findFirst({
      where: {
        ...whereCondition,
        status: { not: 'deleted' },
        file: {
          owner_id: userId,
          deleted_at: null,
        },
      },
      include: {
        file: true,
      },
    });

    if (!link) {
      throw new NotFoundException('Không tìm thấy link chia sẻ hoặc link đã bị xóa');
    }

    return this.mapToResponse(link);
  }

  /**
   * C2 — Xóa link của người dùng (hỗ trợ cả ID số và Slug chuỗi)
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
        status: { not: 'deleted' },
        file: {
          owner_id: userId,
        },
      },
      include: {
        file: true,
      },
    });

    if (!link) {
      throw new NotFoundException('Không tìm thấy link chia sẻ hoặc link đã bị xóa trước đó');
    }

    let shouldDeletePhysicalFile = false;

    await this.prisma.$transaction(async (tx) => {
      // 1. Xóa hẳn link khỏi cơ sở dữ liệu (Hard Delete)
      await tx.link.delete({
        where: { id: link.id },
      });

      // 2. Kiểm tra xem file này còn link nào khác đang dùng chung không
      const otherActiveLinks = await tx.link.count({
        where: {
          file_id: link.file_id,
        },
      });

      // 3. Nếu không còn link nào khác tham chiếu tới file:
      // Xóa hẳn file khỏi DB và hoàn lại dung lượng tài khoản cho user
      if (otherActiveLinks === 0) {
        shouldDeletePhysicalFile = true;

        await tx.file.delete({
          where: { id: link.file_id },
        });

        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { storage_used_bytes: true },
        });

        const currentUsed = user?.storage_used_bytes ?? 0n;
        const newUsed =
          currentUsed > link.file.size_bytes
            ? currentUsed - link.file.size_bytes
            : 0n;

        await tx.user.update({
          where: { id: userId },
          data: { storage_used_bytes: newUsed },
        });
      }
    });

    // 4. Xóa file vật lý trên đĩa sau khi DB commit thành công
    if (shouldDeletePhysicalFile) {
      await this.storageService.deleteFile(link.file.storage_key);
    }

    return { message: 'Đã xóa hoàn toàn link khỏi hệ thống' };
  }

  /**
   * Sinh chuỗi slug ngẫu nhiên 8 ký tự không trùng lặp
   */
  private async generateUniqueSlug(): Promise<string> {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const slugLength = 8;

    for (let attempt = 0; attempt < 5; attempt++) {
      let slug = '';
      const randomBytes = crypto.randomBytes(slugLength);
      for (let i = 0; i < slugLength; i++) {
        slug += chars[randomBytes[i] % chars.length];
      }

      const existing = await this.prisma.link.findUnique({
        where: { slug },
        select: { id: true },
      });

      if (!existing) {
        return slug;
      }
    }

    // Fallback nanoid ngẫu nhiên 10 ký tự
    return crypto.randomBytes(6).toString('base64url');
  }

  /**
   * Map dữ liệu Prisma entity sang Response DTO
   */
  private mapToResponse(link: any): LinkResponseDto {
    return {
      id: link.id,
      slug: link.slug,
      title: link.title,
      access_mode: link.access_mode,
      status: link.status,
      share_path: `/links/${link.slug}`,
      access_count: link.access_count,
      download_count: link.download_count,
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
}
