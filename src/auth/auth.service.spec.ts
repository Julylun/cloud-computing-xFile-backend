import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service.js';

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
