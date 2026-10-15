import {
  BadRequestException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkAccessMode } from '../generated/prisma/enums.js';
import { LinksService } from './links.service.js';

describe('LinksService', () => {
  let service: LinksService;
  let prismaMock: any;
  let storageMock: any;

  beforeEach(() => {
    prismaMock = {
      link: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
        delete: vi.fn().mockResolvedValue({}),
        count: vi.fn().mockResolvedValue(0),
      },
      file: {
        update: vi.fn().mockResolvedValue({}),
        delete: vi.fn().mockResolvedValue({}),
      },
      user: {
        update: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockImplementation(async (callback) => {
        if (typeof callback === 'function') {
          return callback(prismaMock);
        }
        return Promise.all(callback);
      }),
    };

    storageMock = {
      moveTempToStorage: vi.fn().mockResolvedValue({
        storageKey: '1/mock-uuid/test.pdf',
        absolutePath: '/uploads/1/mock-uuid/test.pdf',
      }),
      deleteTempFile: vi.fn().mockResolvedValue(undefined),
      deleteFile: vi.fn().mockResolvedValue(undefined),
    };

    service = new LinksService(prismaMock, storageMock);
  });

  it('từ chối nếu không có file đính kèm', async () => {
    await expect(
      service.createLink(1, null as any, { access_mode: LinkAccessMode.public }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('từ chối nếu dung lượng file vượt quá 500MB', async () => {
    const hugeFile: any = {
      path: '/tmp/huge.zip',
      size: 501 * 1024 * 1024,
      originalname: 'huge.zip',
    };

    await expect(
      service.createLink(1, hugeFile, { access_mode: LinkAccessMode.public }),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(storageMock.deleteTempFile).toHaveBeenCalledWith('/tmp/huge.zip');
  });

  it('tạo link public thành công và tăng storage_used_bytes', async () => {
    const mockFile: any = {
      path: '/tmp/test.pdf',
      size: 1024 * 1024,
      originalname: 'test.pdf',
      mimetype: 'application/pdf',
    };

    prismaMock.file = {
      create: vi.fn().mockResolvedValue({
        id: 10,
        original_name: 'test.pdf',
        size_bytes: BigInt(1024 * 1024),
        mime_type: 'application/pdf',
        created_at: new Date(),
      }),
      update: vi.fn(),
    };

    prismaMock.link.create = vi.fn().mockResolvedValue({
      id: 1,
      file_id: 10,
      slug: 'abc12345',
      title: 'Tài liệu test',
      access_mode: LinkAccessMode.public,
      status: 'active',
      access_count: 0,
      download_count: 0,
      created_at: new Date(),
      file: {
        id: 10,
        original_name: 'test.pdf',
        size_bytes: BigInt(1024 * 1024),
        mime_type: 'application/pdf',
        created_at: new Date(),
      },
    });

    const result = await service.createLink(1, mockFile, {
      title: 'Tài liệu test',
      access_mode: LinkAccessMode.public,
    });

    expect(result.slug).toBe('abc12345');
    expect(result.access_mode).toBe(LinkAccessMode.public);
    expect(result.file.original_name).toBe('test.pdf');
    expect(storageMock.moveTempToStorage).toHaveBeenCalled();
  });

  it('dọn dẹp file vật lý nếu quá trình lưu DB thất bại', async () => {
    const mockFile: any = {
      path: '/tmp/test.pdf',
      size: 1000,
      originalname: 'test.pdf',
    };

    prismaMock.$transaction.mockRejectedValue(new Error('DB Connection Failed'));

    await expect(
      service.createLink(1, mockFile, { access_mode: LinkAccessMode.public }),
    ).rejects.toThrow('DB Connection Failed');

    expect(storageMock.deleteFile).toHaveBeenCalledWith('1/mock-uuid/test.pdf');
  });

  describe('deleteLink (C2)', () => {
    it('ném lỗi NotFoundException nếu link không tồn tại hoặc đã bị xóa', async () => {
      prismaMock.link.findFirst.mockResolvedValue(null);

      await expect(service.deleteLink(1, 999)).rejects.toThrow(
        'Không tìm thấy link chia sẻ hoặc link đã bị xóa trước đó',
      );
    });

    it('xóa link và xóa luôn file vật lý khi không còn link nào khác trỏ tới file', async () => {
      const mockLink = {
        id: 5,
        slug: 'test-slug',
        file_id: 20,
        file: {
          id: 20,
          storage_key: '1/uuid-1/doc.pdf',
          size_bytes: BigInt(5000),
        },
      };

      prismaMock.link.findFirst.mockResolvedValue(mockLink);
      prismaMock.link.count.mockResolvedValue(0); // Không còn link active nào
      prismaMock.user.findUnique = vi.fn().mockResolvedValue({
        storage_used_bytes: BigInt(10000),
      });

      const res = await service.deleteLink(1, 5);

      expect(res).toEqual({ message: 'Đã xóa hoàn toàn link khỏi hệ thống' });
      expect(prismaMock.link.delete).toHaveBeenCalledWith({
        where: { id: 5 },
      });
      expect(prismaMock.file.delete).toHaveBeenCalledWith({
        where: { id: 20 },
      });
      expect(storageMock.deleteFile).toHaveBeenCalledWith('1/uuid-1/doc.pdf');
    });

    it('xóa link nhưng KHÔNG xóa file vật lý nếu vẫn còn link active khác trỏ tới file', async () => {
      const mockLink = {
        id: 5,
        slug: 'test-slug',
        file_id: 20,
        file: {
          id: 20,
          storage_key: '1/uuid-1/doc.pdf',
          size_bytes: BigInt(5000),
        },
      };

      prismaMock.link.findFirst.mockResolvedValue(mockLink);
      prismaMock.link.count.mockResolvedValue(1); // Còn 1 link active khác

      const res = await service.deleteLink(1, 'test-slug');

      expect(res).toEqual({ message: 'Đã xóa hoàn toàn link khỏi hệ thống' });
      expect(prismaMock.link.delete).toHaveBeenCalledWith({
        where: { id: 5 },
      });
      expect(storageMock.deleteFile).not.toHaveBeenCalled();
    });
  });
});

