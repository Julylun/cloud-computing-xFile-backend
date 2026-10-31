import { BadRequestException, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  let service: UsersService;
  let prismaMock: any;

  beforeEach(() => {
    prismaMock = {
      user: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      authToken: {
        updateMany: vi.fn(),
      },
      $transaction: vi.fn().mockImplementation(async (callback) => {
        if (typeof callback === 'function') {
          return callback(prismaMock);
        }
        return Promise.all(callback);
      }),
    };

    service = new UsersService(prismaMock);
  });

  describe('updateProfile (A3 - Đổi tên)', () => {
    it('cập nhật tên hiển thị thành công', async () => {
      prismaMock.user.update.mockResolvedValue({
        id: 1,
        email: 'user@example.com',
        username: 'testuser',
        display_name: 'Nguyễn Văn Mới',
        storage_used_bytes: BigInt(2048),
        status: 'active',
        created_at: new Date(),
        updated_at: new Date(),
      });

      const res = await service.updateProfile(1, { display_name: '  Nguyễn Văn Mới  ' });

      expect(res.display_name).toBe('Nguyễn Văn Mới');
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { display_name: 'Nguyễn Văn Mới' },
        select: expect.any(Object),
      });
    });
  });

  describe('changePassword (A4 - Đổi mật khẩu)', () => {
    it('từ chối nếu mật khẩu hiện tại không chính xác', async () => {
      const hashedOld = await bcrypt.hash('CorrectPass123', 10);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 1,
        password_hash: hashedOld,
      });

      await expect(
        service.changePassword(1, {
          current_password: 'WrongPassword',
          new_password: 'NewPassword123',
          confirm_password: 'NewPassword123',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('từ chối nếu mật khẩu mới trùng mật khẩu cũ', async () => {
      const hashedOld = await bcrypt.hash('SamePassword123', 10);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 1,
        password_hash: hashedOld,
      });

      await expect(
        service.changePassword(1, {
          current_password: 'SamePassword123',
          new_password: 'SamePassword123',
          confirm_password: 'SamePassword123',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('đổi mật khẩu thành công và thu hồi toàn bộ token cũ', async () => {
      const hashedOld = await bcrypt.hash('OldPassword123', 10);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 1,
        password_hash: hashedOld,
      });
      prismaMock.user.update.mockResolvedValue({});
      prismaMock.authToken.updateMany.mockResolvedValue({ count: 2 });

      const res = await service.changePassword(1, {
        current_password: 'OldPassword123',
        new_password: 'NewSuperPassword123',
        confirm_password: 'NewSuperPassword123',
      });

      expect(res.message).toContain('Đổi mật khẩu thành công');
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { password_hash: expect.any(String) },
      });
      expect(prismaMock.authToken.updateMany).toHaveBeenCalledWith({
        where: { user_id: 1, revoked_at: null },
        data: { revoked_at: expect.any(Date) },
      });
    });
  });
});
