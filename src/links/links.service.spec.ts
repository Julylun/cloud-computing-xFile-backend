import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpiryMode, LinkAccessMode, LinkStatus } from '../generated/prisma/enums.js';
import { LinksService } from './links.service.js';

describe('LinksService - Mô hình 1 File N Links & Guest Upload', () => {
  let service: LinksService;
  let prismaMock: any;
  let storageMock: any;
  let shareNotificationMock: any;
  let notificationsMock: any;

  beforeEach(() => {
    prismaMock = {
      link: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
        delete: vi.fn().mockResolvedValue({}),
        count: vi.fn().mockResolvedValue(0),
      },
      linkAnalyticsEvent: {
        create: vi.fn().mockResolvedValue({}),
        findMany: vi.fn().mockResolvedValue([]),
        groupBy: vi.fn().mockResolvedValue([]),
      },
      $queryRaw: vi.fn(),
      file: {
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
        delete: vi.fn().mockResolvedValue({}),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue({
          display_name: 'Owner User',
          email: 'owner@example.com',
          username: 'owner',
        }),
        findMany: vi.fn().mockResolvedValue([{ id: 4 }]),
        update: vi.fn().mockResolvedValue({}),
      },
      teamMember: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
      },
      $transaction: vi.fn().mockImplementation(async (callback) => {
        if (typeof callback === 'function') {
          return callback(prismaMock);
        }
        return Promise.all(callback);
      }),
    };

    storageMock = {
      fixFilenameEncoding: vi.fn().mockImplementation((name) => name),
      moveTempToStorage: vi.fn().mockResolvedValue({
        storageKey: '1/mock-uuid/test.pdf',
        absolutePath: '/uploads/1/mock-uuid/test.pdf',
      }),
      resolveAbsolutePath: vi.fn().mockReturnValue('/uploads/1/mock-uuid/test.pdf'),
      fileExists: vi.fn().mockReturnValue(true),
      deleteTempFile: vi.fn().mockResolvedValue(undefined),
      deleteFile: vi.fn().mockResolvedValue(undefined),
    };

    shareNotificationMock = {
      sendFileSharedNotification: vi.fn().mockResolvedValue(undefined),
    };

    notificationsMock = {
      createFileSharedNotifications: vi.fn().mockResolvedValue(undefined),
    };

    service = new LinksService(prismaMock, storageMock, shareNotificationMock, notificationsMock);
  });

  describe('createLink (User)', () => {
    it('từ chối nếu không truyền file_id', async () => {
      await expect(
        service.createLink(1, { file_id: 0 as any }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('từ chối nếu file không tồn tại hoặc không thuộc sở hữu của user', async () => {
      prismaMock.file.findFirst.mockResolvedValue(null);

      await expect(
        service.createLink(1, { file_id: 99 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('tạo link thành công theo format <userId>/files/<custom-link>', async () => {
      const mockFile = {
        id: 10,
        owner_id: 1,
        original_name: 'bao_cao.pdf',
        size_bytes: BigInt(2048),
        mime_type: 'application/pdf',
        storage_key: '1/uuid/bao_cao.pdf',
        created_at: new Date(),
      };
      prismaMock.file.findFirst.mockResolvedValue(mockFile);

      prismaMock.link.create.mockResolvedValue({
        id: 1,
        file_id: 10,
        slug: '1/files/nhom-a',
        title: 'Báo cáo cho nhóm A',
        access_mode: LinkAccessMode.public,
        status: LinkStatus.active,
        expiry_mode: ExpiryMode.none,
        expires_at: null,
        max_access_count: null,
        access_count: 0,
        download_count: 0,
        created_at: new Date(),
        link_teams: [],
        link_email_allowlist: [],
        file: mockFile,
      });

      const res = await service.createLink(1, {
        file_id: 10,
        custom_slug: 'nhom-a',
        title: 'Báo cáo cho nhóm A',
      });

      expect(res.slug).toBe('1/files/nhom-a');
      expect(res.share_path).toBe('/1/files/nhom-a');
      expect(res.file.id).toBe(10);
      expect(res.file.original_name).toBe('bao_cao.pdf');
    });

    it('báo lỗi xung đột ConflictException nếu custom_slug đã tồn tại', async () => {
      prismaMock.file.findFirst.mockResolvedValue({
        id: 10,
        owner_id: 1,
        original_name: 'test.pdf',
      });
      prismaMock.link.findUnique.mockResolvedValue({ id: 99, slug: '1/files/nhom-a' });

      await expect(
        service.createLink(1, {
          file_id: 10,
          custom_slug: 'nhom-a',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('tạo link cấu hình giới hạn K lần tải và giới hạn thời gian', async () => {
      const mockFile = {
        id: 10,
        owner_id: 1,
        original_name: 'bao_cao.pdf',
        size_bytes: BigInt(2048),
        mime_type: 'application/pdf',
        storage_key: '1/uuid/bao_cao.pdf',
        created_at: new Date(),
      };
      prismaMock.file.findFirst.mockResolvedValue(mockFile);
      prismaMock.teamMember.findMany.mockResolvedValue([{ team_id: 2 }]);

      const futureDate = new Date(Date.now() + 86400000).toISOString();

      prismaMock.link.create.mockResolvedValue({
        id: 2,
        file_id: 10,
        slug: '1/files/nhom-b',
        title: 'Link cho nhóm B',
        access_mode: LinkAccessMode.public,
        status: LinkStatus.active,
        expiry_mode: ExpiryMode.access_count,
        expires_at: new Date(futureDate),
        max_access_count: 3,
        access_count: 0,
        download_count: 0,
        created_at: new Date(),
        link_teams: [{ team: { id: 2, name: 'Nhóm B' } }],
        link_email_allowlist: [],
        file: mockFile,
      });

      const res = await service.createLink(1, {
        file_id: 10,
        custom_slug: 'nhom-b',
        max_access_count: 3,
        expires_at: futureDate,
        team_ids: [2],
      });

      expect(res.max_access_count).toBe(3);
      expect(res.teams?.[0].name).toBe('Nhóm B');
    });

    it('từ chối khi gắn link vào team mà user không phải thành viên', async () => {
      prismaMock.file.findFirst.mockResolvedValue({
        id: 10,
        owner_id: 1,
        original_name: 'bao_cao.pdf',
        size_bytes: BigInt(2048),
        mime_type: 'application/pdf',
        storage_key: '1/uuid/bao_cao.pdf',
        created_at: new Date(),
      });
      prismaMock.teamMember.findMany.mockResolvedValue([]);

      await expect(
        service.createLink(1, {
          file_id: 10,
          team_ids: [99],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prismaMock.link.create).not.toHaveBeenCalled();
    });

    it('gửi email thông báo kèm link URL-encoded khi share riêng cho email', async () => {
      const mockFile = {
        id: 10,
        owner_id: 1,
        original_name: 'bao_cao.pdf',
        size_bytes: BigInt(2048),
        mime_type: 'application/pdf',
        storage_key: '1/uuid/bao_cao.pdf',
        created_at: new Date(),
      };
      prismaMock.file.findFirst.mockResolvedValue(mockFile);
      prismaMock.link.create.mockResolvedValue({
        id: 15,
        file_id: 10,
        slug: '1/files/share-email',
        title: 'Báo cáo tài chính',
        access_mode: LinkAccessMode.public,
        status: LinkStatus.active,
        expiry_mode: ExpiryMode.none,
        expires_at: null,
        max_access_count: null,
        access_count: 0,
        download_count: 0,
        created_at: new Date(),
        link_teams: [],
        link_email_allowlist: [{ email: 'friend@example.com' }],
        file: mockFile,
      });

      const res = await service.createLink(
        1,
        {
          file_id: 10,
          custom_slug: 'share-email',
          allowed_emails: ['Friend@Example.com'],
        },
        'https://xfile.julylun.io.vn',
      );

      expect(res.share_url).toBe(
        'https://xfile.julylun.io.vn/g/15?path=%2F1%2Ffiles%2Fshare-email',
      );
      expect(shareNotificationMock.sendFileSharedNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientEmails: ['friend@example.com'],
          shareUrl: 'https://xfile.julylun.io.vn/g/15?path=%2F1%2Ffiles%2Fshare-email',
          fileName: 'Báo cáo tài chính',
        }),
      );
      expect(notificationsMock.createFileSharedNotifications).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientUserIds: [4],
          linkId: 15,
          shareUrl: 'https://xfile.julylun.io.vn/g/15?path=%2F1%2Ffiles%2Fshare-email',
        }),
      );
    });

    it('gửi email thông báo tới các thành viên trong team khi share qua team', async () => {
      const mockFile = {
        id: 10,
        owner_id: 1,
        original_name: 'tai_lieu.pdf',
        size_bytes: BigInt(4096),
        mime_type: 'application/pdf',
        storage_key: '1/uuid/tai_lieu.pdf',
        created_at: new Date(),
      };
      prismaMock.file.findFirst.mockResolvedValue(mockFile);
      prismaMock.teamMember.findMany
        .mockResolvedValueOnce([{ team_id: 2 }])
        .mockResolvedValueOnce([
          { user_id: 1, user: { email: 'owner@example.com' } },
          { user_id: 2, user: { email: 'member1@example.com' } },
          { user_id: 3, user: { email: 'member2@example.com' } },
        ]);
      prismaMock.link.create.mockResolvedValue({
        id: 22,
        file_id: 10,
        slug: '1/files/team-doc',
        title: 'Tài liệu nhóm',
        access_mode: LinkAccessMode.public,
        status: LinkStatus.active,
        expiry_mode: ExpiryMode.none,
        expires_at: null,
        max_access_count: null,
        access_count: 0,
        download_count: 0,
        created_at: new Date(),
        link_teams: [{ team: { id: 2, name: 'Team Cloud' } }],
        link_email_allowlist: [],
        file: mockFile,
      });

      await service.createLink(
        1,
        {
          file_id: 10,
          custom_slug: 'team-doc',
          team_ids: [2],
        },
        'https://xfile.julylun.io.vn',
      );

      expect(shareNotificationMock.sendFileSharedNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientEmails: ['member1@example.com', 'member2@example.com'],
          teamNames: ['Team Cloud'],
          shareUrl: 'https://xfile.julylun.io.vn/g/22?path=%2F1%2Ffiles%2Fteam-doc',
        }),
      );
      expect(notificationsMock.createFileSharedNotifications).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientUserIds: [2, 3],
          teamId: 2,
          teamNames: ['Team Cloud'],
          linkId: 22,
          shareUrl: 'https://xfile.julylun.io.vn/g/22?path=%2F1%2Ffiles%2Fteam-doc',
        }),
      );
    });
  });

  describe('createGuestLink (B2 - Guest Upload 50MB, Hạn 24h)', () => {
    it('từ chối nếu file khách vượt quá 50MB', async () => {
      const largeFile: any = {
        path: '/tmp/large.zip',
        size: 51 * 1024 * 1024,
        originalname: 'large.zip',
      };

      await expect(service.createGuestLink(largeFile)).rejects.toBeInstanceOf(
        PayloadTooLargeException,
      );
      expect(storageMock.deleteTempFile).toHaveBeenCalledWith('/tmp/large.zip');
    });

    it('upload file thành công cho khách, tạo link dạng guess/files/<uuid> có hạn 24h', async () => {
      const mockFile: any = {
        path: '/tmp/guest-doc.pdf',
        size: 20 * 1024 * 1024,
        originalname: 'guest-doc.pdf',
        mimetype: 'application/pdf',
      };

      storageMock.moveTempToStorage.mockResolvedValue({
        storageKey: 'guest/uuid-123/guest-doc.pdf',
        absolutePath: '/uploads/guest/uuid-123/guest-doc.pdf',
      });

      prismaMock.file.create = vi.fn().mockResolvedValue({
        id: 50,
        owner_id: null,
        original_name: 'guest-doc.pdf',
        size_bytes: BigInt(20 * 1024 * 1024),
        mime_type: 'application/pdf',
        storage_key: 'guest/uuid-123/guest-doc.pdf',
        created_at: new Date(),
      });

      prismaMock.link.create = vi.fn().mockImplementation(({ data }) => ({
        id: 100,
        ...data,
        file: {
          id: 50,
          original_name: 'guest-doc.pdf',
          size_bytes: BigInt(20 * 1024 * 1024),
          mime_type: 'application/pdf',
          created_at: new Date(),
        },
      }));

      const res = await service.createGuestLink(mockFile);

      expect(res.slug).toMatch(/^guess\/files\//);
      expect(res.share_path).toMatch(/^\/guess\/files\//);
      expect(res.expires_in).toBe('24 hours');
      expect(res.max_file_size).toBe('50MB');
      expect(res.file.original_name).toBe('guest-doc.pdf');
    });
  });

  describe('cleanupExpiredGuestFiles (cron dọn file guest hết hạn)', () => {
    const expiredLink = (id: number, fileId: number, storageKey: string) => ({
      id,
      file_id: fileId,
      slug: `guess/files/uuid-${id}`,
      file: { id: fileId, storage_key: storageKey },
    });

    it('xóa link, file trong DB và file trên đĩa, trả về số file đã xóa', async () => {
      prismaMock.link.findMany.mockResolvedValue([
        expiredLink(1, 11, 'guest/uuid-1/a.pdf'),
        expiredLink(2, 22, 'guest/uuid-2/b.pdf'),
      ]);

      const count = await service.cleanupExpiredGuestFiles();

      expect(count).toBe(2);
      expect(prismaMock.link.delete).toHaveBeenCalledWith({ where: { id: 1 } });
      expect(prismaMock.link.delete).toHaveBeenCalledWith({ where: { id: 2 } });
      expect(prismaMock.file.delete).toHaveBeenCalledWith({ where: { id: 11 } });
      expect(prismaMock.file.delete).toHaveBeenCalledWith({ where: { id: 22 } });
      expect(storageMock.deleteFile).toHaveBeenCalledWith('guest/uuid-1/a.pdf');
      expect(storageMock.deleteFile).toHaveBeenCalledWith('guest/uuid-2/b.pdf');
    });

    it('trả về 0 và không gọi xóa gì khi không có file hết hạn', async () => {
      prismaMock.link.findMany.mockResolvedValue([]);

      const count = await service.cleanupExpiredGuestFiles();

      expect(count).toBe(0);
      expect(prismaMock.link.delete).not.toHaveBeenCalled();
      expect(prismaMock.file.delete).not.toHaveBeenCalled();
      expect(storageMock.deleteFile).not.toHaveBeenCalled();
    });

    it('chỉ đếm file xóa thành công, lỗi 1 file không làm hỏng cả lượt dọn', async () => {
      prismaMock.link.findMany.mockResolvedValue([
        expiredLink(1, 11, 'guest/uuid-1/a.pdf'),
        expiredLink(2, 22, 'guest/uuid-2/b.pdf'),
      ]);

      // File thứ nhất lỗi khi xóa bản ghi DB.
      prismaMock.link.delete.mockImplementation(({ where }: any) => {
        if (where.id === 1) {
          return Promise.reject(new Error('DB tạm thời không phản hồi'));
        }
        return Promise.resolve({});
      });

      const count = await service.cleanupExpiredGuestFiles();

      // Chỉ file thứ hai xóa được nên số đếm phải là 1, không phải 2.
      expect(count).toBe(1);
      expect(prismaMock.link.delete).toHaveBeenCalledTimes(2);
    });

    it('không xóa file trên đĩa nếu xóa bản ghi DB thất bại', async () => {
      prismaMock.link.findMany.mockResolvedValue([
        expiredLink(1, 11, 'guest/uuid-1/a.pdf'),
      ]);
      prismaMock.link.delete.mockRejectedValue(new Error('DB lỗi'));

      const count = await service.cleanupExpiredGuestFiles();

      expect(count).toBe(0);
      expect(storageMock.deleteFile).not.toHaveBeenCalled();
    });
  });

  describe('deleteLink', () => {
    it('xóa link thành công nhưng KHÔNG xóa file vật lý (1 File N Links)', async () => {
      const mockLink = {
        id: 5,
        slug: '1/files/nhom-a',
        file_id: 10,
        file: {
          id: 10,
          owner_id: 1,
          storage_key: '1/uuid/file.pdf',
        },
      };

      prismaMock.link.findFirst.mockResolvedValue(mockLink);

      const res = await service.deleteLink(1, 5);

      expect(res).toEqual({ message: 'Đã xóa link chia sẻ thành công' });
      expect(prismaMock.link.delete).toHaveBeenCalledWith({
        where: { id: 5 },
      });
      // Đảm bảo không xóa file
      expect(storageMock.deleteFile).not.toHaveBeenCalled();
      expect(prismaMock.file.delete).not.toHaveBeenCalled();
    });
  });

  describe('downloadLink', () => {
    it('chặn tải nếu link đã vượt quá số lần tải tối đa K lần', async () => {
      prismaMock.link.findFirst.mockResolvedValue({
        id: 1,
        slug: '1/files/nhom-b',
        status: LinkStatus.active,
        max_access_count: 3,
        download_count: 3,
        access_mode: LinkAccessMode.public,
        link_teams: [],
        link_email_allowlist: [],
        file: {
          id: 10,
          owner_id: 1,
          storage_key: '1/uuid/file.pdf',
          original_name: 'file.pdf',
          mime_type: 'application/pdf',
          size_bytes: BigInt(100),
        },
      });

      await expect(
        service.downloadLink(1, 'nhom-b'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('chặn tải và tự động dọn dẹp file khách nếu link khách quá 24h', async () => {
      prismaMock.link.findFirst.mockResolvedValue({
        id: 99,
        slug: 'guess/files/uuid-expired',
        status: LinkStatus.active,
        expires_at: new Date(Date.now() - 5000), // đã quá 24h
        access_mode: LinkAccessMode.public,
        link_teams: [],
        link_email_allowlist: [],
        file: {
          id: 88,
          owner_id: null, // file của guest
          storage_key: 'guest/uuid-expired/test.pdf',
          original_name: 'test.pdf',
        },
      });

      await expect(
        service.downloadLink('guess', 'uuid-expired'),
      ).rejects.toThrow('Link chia sẻ của khách đã hết hạn tải sau 24h và đã bị xóa khỏi hệ thống');

      expect(storageMock.deleteFile).toHaveBeenCalledWith('guest/uuid-expired/test.pdf');
    });

    it('cho phép tải và tăng download_count khi hợp lệ', async () => {
      prismaMock.link.findFirst.mockResolvedValue({
        id: 1,
        slug: '1/files/nhom-a',
        status: LinkStatus.active,
        expires_at: null,
        max_access_count: null,
        download_count: 0,
        access_mode: LinkAccessMode.public,
        link_teams: [],
        link_email_allowlist: [],
        file: {
          id: 10,
          owner_id: 1,
          storage_key: '1/uuid/file.pdf',
          original_name: 'file.pdf',
          mime_type: 'application/pdf',
          size_bytes: BigInt(100),
        },
      });

      const res = await service.downloadLink(1, 'nhom-a');

      expect(res.originalName).toBe('file.pdf');
      expect(prismaMock.link.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: {
          download_count: { increment: 1 },
          access_count: { increment: 1 },
        },
      });
      expect(prismaMock.linkAnalyticsEvent.create).toHaveBeenCalledWith({
        data: {
          link_id: 1,
          event_type: 'download',
          visitor_hash: expect.any(String),
        },
      });
    });

    it('chủ file được tải không giới hạn kể cả khi đã đạt max_access_count và không làm tăng download_count', async () => {
      prismaMock.link.findFirst.mockResolvedValue({
        id: 1,
        slug: '1/files/limited',
        status: LinkStatus.active,
        expires_at: null,
        max_access_count: 2,
        download_count: 2,
        access_mode: LinkAccessMode.public,
        link_teams: [],
        link_email_allowlist: [],
        file: {
          id: 10,
          owner_id: 1,
          storage_key: '1/uuid/file.pdf',
          original_name: 'file.pdf',
          mime_type: 'application/pdf',
          size_bytes: BigInt(100),
        },
      });

      const ownerUser = {
        id: 1,
        email: 'owner@example.com',
        username: 'owner',
        display_name: 'Owner',
      };

      const res = await service.downloadLink(1, 'limited', ownerUser);

      expect(res.originalName).toBe('file.pdf');
      expect(prismaMock.link.update).not.toHaveBeenCalled();
      expect(prismaMock.linkAnalyticsEvent.create).not.toHaveBeenCalled();
    });

    it('chủ file vẫn xem được thông tin link công khai ngay cả khi link đã đạt giới hạn lượt tải', async () => {
      prismaMock.link.findFirst.mockResolvedValue({
        id: 1,
        slug: '1/files/limited',
        title: 'Limited file',
        status: LinkStatus.active,
        expiry_mode: ExpiryMode.access_count,
        expires_at: null,
        max_access_count: 1,
        access_count: 1,
        download_count: 1,
        access_mode: LinkAccessMode.public,
        created_at: new Date(),
        link_teams: [],
        link_email_allowlist: [],
        file: {
          id: 10,
          owner_id: 1,
          storage_key: '1/uuid/file.pdf',
          original_name: 'file.pdf',
          mime_type: 'application/pdf',
          size_bytes: BigInt(100),
          created_at: new Date(),
        },
      });

      const ownerUser = {
        id: 1,
        email: 'owner@example.com',
        username: 'owner',
        display_name: 'Owner',
      };

      const res = await service.getPublicLink(1, 'limited', ownerUser);
      expect(res.id).toBe(1);
    });
  });

  describe('getMyLinkAnalytics', () => {
    it('trả số liệu theo từng link và bổ sung ngày không có hoạt động', async () => {
      prismaMock.link.findFirst.mockResolvedValue({
        id: 8,
        slug: '1/files/report',
        title: 'Báo cáo',
        download_count: 4,
        file: { id: 12, original_name: 'report.pdf' },
      });
      prismaMock.link.findMany.mockResolvedValue([
        { id: 8, download_count: 4 },
        { id: 9, download_count: 6 },
      ]);
      prismaMock.$queryRaw
        .mockResolvedValueOnce([{
          view_count: 5n,
          download_count: 2n,
          unique_visitors: 3n,
          last_accessed_at: new Date('2026-11-13T10:00:00.000Z'),
        }])
        .mockResolvedValueOnce([{
          view_count: 2n,
          download_count: 1n,
          unique_visitors: 2n,
          last_accessed_at: new Date('2026-11-13T10:00:00.000Z'),
        }])
        .mockResolvedValueOnce([{
          date: new Date().toISOString().slice(0, 10),
          view_count: 2n,
          download_count: 1n,
        }]);

      const result = await service.getMyLinkAnalytics(1, 8, 7);

      expect(result.file_id).toBe(12);
      expect(result.all_time).toMatchObject({
        view_count: 5,
        download_count: 10,
        unique_visitors: 3,
      });
      expect(prismaMock.link.findMany).toHaveBeenCalledWith({
        where: { file_id: 12, status: { not: LinkStatus.deleted } },
        select: { id: true, download_count: true },
      });
      expect(result.daily).toHaveLength(7);
      expect(result.daily.reduce((sum, day) => sum + day.view_count, 0)).toBe(2);
      expect(result.recent_activity).toEqual([]);
    });

    it('chỉ cho phép chủ sở hữu xem thống kê link của họ', async () => {
      prismaMock.link.findFirst.mockResolvedValue(null);

      await expect(service.getMyLinkAnalytics(2, 8, 7)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
    });

    it('chỉ chấp nhận kỳ thống kê 7, 30 hoặc 90 ngày', async () => {
      await expect(service.getMyLinkAnalytics(1, 8, 14)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prismaMock.link.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('getPublicLink analytics', () => {
    it('records public views but excludes the link owner', async () => {
      prismaMock.link.findFirst.mockResolvedValue({
        id: 8,
        slug: '1/files/report',
        title: null,
        access_mode: LinkAccessMode.public,
        status: LinkStatus.active,
        expiry_mode: ExpiryMode.none,
        expires_at: null,
        max_access_count: null,
        access_count: 0,
        download_count: 0,
        created_at: new Date(),
        link_teams: [],
        link_email_allowlist: [],
        file: {
          id: 12,
          owner_id: 1,
          original_name: 'report.pdf',
          size_bytes: BigInt(100),
          mime_type: 'application/pdf',
          created_at: new Date(),
        },
      });

      await service.getPublicLink(1, 'report', undefined, '550e8400-e29b-41d4-a716-446655440000');
      expect(prismaMock.linkAnalyticsEvent.create).toHaveBeenCalledWith({
        data: {
          link_id: 8,
          event_type: 'view',
          visitor_hash: expect.any(String),
        },
      });

      prismaMock.linkAnalyticsEvent.create.mockClear();
      await service.getPublicLink(
        1,
        'report',
        { id: 1 } as any,
        '550e8400-e29b-41d4-a716-446655440000',
      );
      expect(prismaMock.linkAnalyticsEvent.create).not.toHaveBeenCalled();
    });

    it('không cấp quyền tải qua team đã bị xóa mềm', async () => {
      prismaMock.link.findFirst.mockResolvedValue({
        id: 2,
        slug: '1/files/team-link',
        status: LinkStatus.active,
        expires_at: null,
        max_access_count: null,
        download_count: 0,
        access_mode: LinkAccessMode.public,
        link_teams: [{ team_id: 7 }],
        link_email_allowlist: [],
        file: {
          id: 10,
          owner_id: 1,
          storage_key: '1/mock-uuid/test.pdf',
          original_name: 'test.pdf',
          mime_type: 'application/pdf',
          size_bytes: BigInt(100),
        },
      });
      // Query chỉ trả về membership của team chưa bị xóa,
      // nên team đã xóa mềm không thể cấp quyền.
      prismaMock.teamMember.findFirst.mockResolvedValue(null);

      await expect(
        service.downloadLink(1, 'team-link', {
          id: 2,
          email: 'member@example.com',
          username: 'member',
          display_name: 'Member',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prismaMock.teamMember.findFirst).toHaveBeenCalledWith({
        where: {
          user_id: 2,
          team_id: { in: [7] },
          team: { deleted_at: null },
        },
      });
      expect(prismaMock.link.update).not.toHaveBeenCalled();
    });
  });
});
