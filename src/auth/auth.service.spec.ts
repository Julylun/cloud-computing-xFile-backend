import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service.js';
import * as crypto from 'node:crypto';

function fakePrisma(user: unknown, record: unknown) {
  const userUpdate = vi.fn().mockResolvedValue({});
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(user), update: userUpdate },
    emailVerification: {
      findFirst: vi.fn().mockResolvedValue(record),
      update: vi.fn().mockResolvedValue({}),
    },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  return { prisma, userUpdate, findOtp: prisma.emailVerification.findFirst };
}

function fakeResetPrisma({
  user = null as any,
  resetToken = null as any,
} = {}) {
  const userUpdate = vi.fn().mockResolvedValue({});
  const resetTokenDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
  const resetTokenCreate = vi.fn().mockResolvedValue({});
  const resetTokenUpdate = vi.fn().mockResolvedValue({});
  const resetTokenFindFirst = vi.fn().mockResolvedValue(resetToken);
  const authTokenUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
  const sendMail = vi.fn().mockResolvedValue({});

  const prisma = {
    user: {
      findUnique: vi.fn().mockResolvedValue(user),
      update: userUpdate,
    },
    passwordResetToken: {
      findFirst: resetTokenFindFirst,
      create: resetTokenCreate,
      deleteMany: resetTokenDeleteMany,
      update: resetTokenUpdate,
    },
    authToken: {
      updateMany: authTokenUpdateMany,
    },
    $transaction: vi.fn().mockImplementation(async (promises) => Promise.all(promises)),
  };

  const mailer = {
    sendMail,
  };

  return {
    prisma,
    mailer,
    userUpdate,
    resetTokenCreate,
    resetTokenDeleteMany,
    resetTokenUpdate,
    resetTokenFindFirst,
    authTokenUpdateMany,
    sendMail,
  };
}

describe('AuthService.verifyOtp', () => {
  it('kích hoạt user khi OTP đúng và còn hạn', async () => {
    const { prisma, userUpdate } = fakePrisma({ id: 7, email: 'a@b.c' }, { id: 99 });
    const service = new AuthService(prisma as never, {} as never, {} as never);

    const result = await service.verifyOtp('a@b.c', { otp: '123456' });

    expect(result).toEqual({ id: 7, email: 'a@b.c', status: 'active' });
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { status: 'active' },
    });
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

  it('chỉ nhận OTP chưa dùng và chưa hết hạn', async () => {
    const { prisma, findOtp } = fakePrisma({ id: 7, email: 'a@b.c' }, { id: 99 });
    const service = new AuthService(prisma as never, {} as never, {} as never);

    await service.verifyOtp('a@b.c', { otp: '123456' });

    const where = findOtp.mock.calls[0][0].where;
    expect(where).toMatchObject({ user_id: 7, otp: '123456', used_at: null });
    expect(where.expires_at.gt).toBeInstanceOf(Date);
  });

  it('từ chối OTP sai hoặc đã hết hạn', async () => {
    const { prisma, userUpdate } = fakePrisma({ id: 7, email: 'a@b.c' }, null);
    const service = new AuthService(prisma as never, {} as never, {} as never);

    await expect(service.verifyOtp('a@b.c', { otp: '000000' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it('từ chối email không tồn tại', async () => {
    const { prisma, findOtp } = fakePrisma(null, null);
    const service = new AuthService(prisma as never, {} as never, {} as never);

    await expect(service.verifyOtp('x@y.z', { otp: '123456' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(findOtp).not.toHaveBeenCalled();
  });
});

describe('AuthService.forgotPassword', () => {
  it('sinh mã OTP và lưu vào password_reset_tokens khi email tồn tại', async () => {
    const user = { id: 10, email: 'test@example.com', status: 'active' };
    const { prisma, mailer, resetTokenCreate, resetTokenDeleteMany } = fakeResetPrisma({ user });
    const service = new AuthService(prisma as never, mailer as never, {} as never);

    const result = await service.forgotPassword('test@example.com');

    expect(result).toHaveProperty('message');
    expect(result.email).toBe('test@example.com');
    expect(resetTokenDeleteMany).toHaveBeenCalledWith({
      where: { user_id: 10 },
    });
    expect(resetTokenCreate).toHaveBeenCalledOnce();
    const createData = resetTokenCreate.mock.calls[0][0].data;
    expect(createData.user_id).toBe(10);
    expect(typeof createData.token_hash).toBe('string');
    expect(createData.otp).toMatch(/^[0-9]{6}$/);
    expect(createData.expires_at).toBeInstanceOf(Date);
  });

  it('từ chối khi email không tồn tại trong hệ thống', async () => {
    const { prisma, mailer } = fakeResetPrisma({ user: null });
    const service = new AuthService(prisma as never, mailer as never, {} as never);

    await expect(service.forgotPassword('notfound@example.com')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('từ chối khi tài khoản đã bị khóa (banned)', async () => {
    const user = { id: 12, email: 'banned@example.com', status: 'banned' };
    const { prisma, mailer } = fakeResetPrisma({ user });
    const service = new AuthService(prisma as never, mailer as never, {} as never);

    await expect(service.forgotPassword('banned@example.com')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});

describe('AuthService.verifyResetOtp', () => {
  it('xác thực thành công khi OTP đúng và còn hạn', async () => {
    const user = { id: 10, email: 'test@example.com', status: 'active' };
    const resetToken = { id: 50, user_id: 10, used_at: null };
    const { prisma, mailer } = fakeResetPrisma({ user, resetToken });
    const service = new AuthService(prisma as never, mailer as never, {} as never);

    const result = await service.verifyResetOtp('test@example.com', '123456');

    expect(result.valid).toBe(true);
    expect(result.email).toBe('test@example.com');
  });

  it('từ chối khi OTP sai hoặc đã hết hạn', async () => {
    const user = { id: 10, email: 'test@example.com', status: 'active' };
    const { prisma, mailer } = fakeResetPrisma({ user, resetToken: null });
    const service = new AuthService(prisma as never, mailer as never, {} as never);

    await expect(service.verifyResetOtp('test@example.com', '999999')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('AuthService.resetPassword', () => {
  it('đặt lại mật khẩu thành công, đánh dấu used_at và revoke token cũ', async () => {
    const user = { id: 10, email: 'test@example.com', status: 'active' };
    const resetToken = { id: 50, user_id: 10, used_at: null };
    const { prisma, mailer, userUpdate, resetTokenUpdate, authTokenUpdateMany } = fakeResetPrisma({
      user,
      resetToken,
    });
    const service = new AuthService(prisma as never, mailer as never, {} as never);

    const result = await service.resetPassword('test@example.com', {
      otp: '123456',
      new_password: 'NewPassword123!',
      confirm_password: 'NewPassword123!',
    });

    expect(result).toHaveProperty('message');
    expect(resetTokenUpdate).toHaveBeenCalledWith({
      where: { id: 50 },
      data: { used_at: expect.any(Date) },
    });
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: 10 },
      data: {
        password_hash: expect.any(String),
      },
    });
    expect(authTokenUpdateMany).toHaveBeenCalledWith({
      where: { user_id: 10, revoked_at: null },
      data: { revoked_at: expect.any(Date) },
    });
  });

  it('từ chối khi mật khẩu xác nhận không trùng khớp', async () => {
    const user = { id: 10, email: 'test@example.com', status: 'active' };
    const { prisma, mailer } = fakeResetPrisma({ user });
    const service = new AuthService(prisma as never, mailer as never, {} as never);

    await expect(
      service.resetPassword('test@example.com', {
        otp: '123456',
        new_password: 'NewPassword123!',
        confirm_password: 'DifferentPassword123!',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('từ chối khi OTP sai hoặc đã hết hạn', async () => {
    const user = { id: 10, email: 'test@example.com', status: 'active' };
    const { prisma, mailer } = fakeResetPrisma({ user, resetToken: null });
    const service = new AuthService(prisma as never, mailer as never, {} as never);

    await expect(
      service.resetPassword('test@example.com', {
        otp: '000000',
        new_password: 'NewPassword123!',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AuthService.cleanupExpiredOtps', () => {
  it('xóa các token đã hết hạn hoặc đã sử dụng', async () => {
    const { prisma } = fakeResetPrisma();
    prisma.passwordResetToken.deleteMany = vi.fn().mockResolvedValue({ count: 5 });
    const service = new AuthService(prisma as never, {} as never, {} as never);

    const count = await service.cleanupExpiredOtps();

    expect(count).toBe(5);
    expect(prisma.passwordResetToken.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          {
            expires_at: {
              lt: expect.any(Date),
            },
          },
          {
            used_at: {
              not: null,
            },
          },
        ],
      },
    });
  });
});
