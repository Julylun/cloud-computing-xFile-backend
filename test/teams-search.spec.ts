import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TeamsModule } from '../src/teams/teams.module.js';

/**
 * Test HTTP cho GET /teams?team_name=&username=
 *
 * Test đi qua JwtAuthGuard thật và ValidationPipe giống main.ts.
 * Prisma được mock nên test không đọc/ghi dữ liệu thật trên Neon.
 */
describe('GET /teams - tìm kiếm team (HTTP)', () => {
  let app: INestApplication<App>;
  let accessToken: string;
  let prismaMock: {
    authToken: {
      findUnique: ReturnType<typeof vi.fn>;
    };
    teamMember: {
      findMany: ReturnType<typeof vi.fn>;
    };
  };

  const owner = {
    id: 1,
    email: 'owner@example.com',
    username: 'owner01',
    display_name: 'Chủ team',
  };

  const makeTeam = (
    overrides: Record<string, unknown> = {},
  ) => ({
    id: 1,
    name: 'Nhóm đồ án A',
    owner_id: 1,
    created_at: new Date('2026-11-01T00:00:00.000Z'),
    team_members: [
      {
        user_id: 1,
        role: 'owner',
        joined_at: new Date('2026-11-01T00:00:00.000Z'),
        user: owner,
      },
      {
        user_id: 2,
        role: 'member',
        joined_at: new Date('2026-11-02T00:00:00.000Z'),
        user: {
          id: 2,
          email: 'nhuan@example.com',
          username: 'nhuanld17',
          display_name: 'Nhuận',
        },
      },
    ],
    ...overrides,
  });

  beforeAll(async () => {
    const tokenHolder = { hash: '' };

    prismaMock = {
      authToken: {
        findUnique: vi.fn().mockImplementation(({ where }) => {
          if (where.token_hash !== tokenHolder.hash) {
            return null;
          }

          return {
            user_id: owner.id,
            expires_at: new Date(Date.now() + 60 * 60 * 1000),
            revoked_at: null,
            user: {
              ...owner,
              status: 'active',
              deleted_at: null,
            },
          };
        }),
      },
      teamMember: {
        findMany: vi.fn(),
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, TeamsModule],
    })
      // Không gọi DB thật khi khởi tạo module.
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();
    // Bật ValidationPipe giống main.ts để test cả bước validate query.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();

    // Tạo JWT thật bằng JwtService của AuthModule, sau đó lưu hash
    // để Prisma giả xác nhận đúng token này đang tồn tại trong DB.
    const jwt = app.get(JwtService);
    accessToken = await jwt.signAsync({
      sub: owner.id,
      email: owner.email,
    });
    tokenHolder.hash = createHash('sha256')
      .update(accessToken)
      .digest('hex');
  });

  beforeEach(() => {
    prismaMock.teamMember.findMany.mockReset();
    prismaMock.authToken.findUnique.mockClear();
    prismaMock.teamMember.findMany.mockResolvedValue([
      { team: makeTeam() },
    ]);
  });

  const auth = () => ({
    Authorization: `Bearer ${accessToken}`,
  });

  /**
   * Trả về 1 bản ghi auth_tokens khác cho đúng 1 request, sau đó khôi phục
   * implementation mặc định để các test phía sau không bị ảnh hưởng.
   */
  const withAuthTokenOnce = async (
    authToken: unknown,
    run: () => Promise<void>,
  ) => {
    const original = prismaMock.authToken.findUnique.getMockImplementation();
    prismaMock.authToken.findUnique.mockResolvedValueOnce(authToken);

    try {
      await run();
    } finally {
      prismaMock.authToken.findUnique.mockImplementation(original!);
    }
  };

  afterAll(async () => {
    await app?.close();
  });

  it('không truyền bộ lọc: trả toàn bộ team của user, đúng shape response', async () => {
    const res = await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .expect(200);

    expect(prismaMock.teamMember.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          user_id: 1,
          team: { deleted_at: null },
        },
        orderBy: { joined_at: 'asc' },
      }),
    );

    expect(res.body).toEqual([
      {
        id: 1,
        name: 'Nhóm đồ án A',
        owner_id: 1,
        created_at: '2026-11-01T00:00:00.000Z',
        members: [
          {
            user_id: 1,
            email: 'owner@example.com',
            display_name: 'Chủ team',
            role: 'owner',
            joined_at: '2026-11-01T00:00:00.000Z',
          },
          {
            user_id: 2,
            email: 'nhuan@example.com',
            display_name: 'Nhuận',
            role: 'member',
            joined_at: '2026-11-02T00:00:00.000Z',
          },
        ],
      },
    ]);
  });

  it('team_name: lọc theo tên team và trim khoảng trắng', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ team_name: '  Nhóm đồ án  ' })
      .expect(200);

    expect(prismaMock.teamMember.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          user_id: 1,
          team: {
            deleted_at: null,
            OR: [
              {
                name: {
                  contains: 'Nhóm đồ án',
                  mode: 'insensitive',
                },
              },
            ],
          },
        },
      }),
    );
  });

  it('username: lọc team có thành viên username khớp', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ username: '  NHUANLD17  ' })
      .expect(200);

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
                        contains: 'NHUANLD17',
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

  it('cả 2 bộ lọc: dùng OR giữa team_name và username', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({
        team_name: 'Nhóm A',
        username: 'nhuan',
      })
      .expect(200);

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
              {
                team_members: {
                  some: {
                    user: {
                      username: {
                        contains: 'nhuan',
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

  it('bộ lọc rỗng: coi như không tìm kiếm', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ team_name: '   ', username: '  ' })
      .expect(200);

    expect(prismaMock.teamMember.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          user_id: 1,
          team: { deleted_at: null },
        },
      }),
    );
  });

  it('không có team khớp: trả mảng rỗng', async () => {
    prismaMock.teamMember.findMany.mockResolvedValue([]);

    const res = await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ team_name: 'không tồn tại' })
      .expect(200);

    expect(res.body).toEqual([]);
  });

  it('bỏ qua tham số lạ nhờ ValidationPipe whitelist', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ team_name: 'Nhóm A', unexpected: 'x' })
      .expect(200);

    const call = prismaMock.teamMember.findMany.mock.calls[0][0];
    expect(JSON.stringify(call)).not.toContain('unexpected');
  });

  it('chỉ có 1 bộ lọc rỗng và bộ lọc kia có giá trị: chỉ áp dụng bộ lọc có giá trị', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ team_name: '   ', username: 'nhuan' })
      .expect(200);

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
                        contains: 'nhuan',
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

  it('ký tự đặc biệt được coi là dữ liệu, không làm thay đổi điều kiện lọc', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ team_name: "100% ' OR 1=1 --" })
      .expect(200);

    const call = prismaMock.teamMember.findMany.mock.calls[0][0];
    expect(call.where.team.OR).toEqual([
      {
        name: {
          contains: "100% ' OR 1=1 --",
          mode: 'insensitive',
        },
      },
    ]);
  });

  it('truyền trùng query param (mảng) trả 400', async () => {
    await request(app.getHttpServer())
      .get('/teams?team_name=Nhóm+A&team_name=Nhóm+B')
      .set(auth())
      .expect(400);

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('team_name quá 255 ký tự trả 400', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ team_name: 'a'.repeat(256) })
      .expect(400);

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('username quá 255 ký tự trả 400', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ username: 'u'.repeat(256) })
      .expect(400);

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('cho phép đúng 255 ký tự', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ team_name: 'a'.repeat(255) })
      .expect(200);

    expect(prismaMock.teamMember.findMany).toHaveBeenCalled();
  });

  it('chỉ query team của user hiện tại và bỏ team đã xóa mềm', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .query({ username: 'nhuan' })
      .expect(200);

    const call = prismaMock.teamMember.findMany.mock.calls[0][0];
    expect(call.where.user_id).toBe(1);
    expect(call.where.team.deleted_at).toBeNull();
  });

  it('không có Authorization header trả 401 và không truy vấn team', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .expect(401);

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('Authorization sai định dạng trả 401', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set('Authorization', 'Token abc')
      .expect(401);

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('JWT giả hoặc sai chữ ký trả 401', async () => {
    await request(app.getHttpServer())
      .get('/teams')
      .set('Authorization', 'Bearer not-a-real-jwt')
      .expect(401);

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('JWT hợp lệ nhưng không có trong bảng auth_tokens trả 401', async () => {
    const jwt = app.get(JwtService);
    const unregisteredToken = await jwt.signAsync({
      sub: owner.id,
      email: owner.email,
      // iat/exp chỉ có độ phân giải giây, nên cần claim riêng để JWT
      // chắc chắn khác accessToken đã đăng ký trong auth_tokens.
      jti: 'token-khong-dang-ky',
    });

    await request(app.getHttpServer())
      .get('/teams')
      .set('Authorization', `Bearer ${unregisteredToken}`)
      .expect(401);

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('JWT hợp lệ nhưng token đã bị thu hồi trả 401', async () => {
    const original = prismaMock.authToken.findUnique.getMockImplementation();
    prismaMock.authToken.findUnique.mockResolvedValueOnce({
      user_id: owner.id,
      expires_at: new Date(Date.now() + 60 * 60 * 1000),
      revoked_at: new Date(),
      user: {
        ...owner,
        status: 'active',
        deleted_at: null,
      },
    });

    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .expect(401);

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
    prismaMock.authToken.findUnique.mockImplementation(original!);
  });

  it('JWT hợp lệ nhưng tài khoản bị khóa trả 401', async () => {
    const original = prismaMock.authToken.findUnique.getMockImplementation();
    prismaMock.authToken.findUnique.mockResolvedValueOnce({
      user_id: owner.id,
      expires_at: new Date(Date.now() + 60 * 60 * 1000),
      revoked_at: null,
      user: {
        ...owner,
        status: 'banned',
        deleted_at: null,
      },
    });

    await request(app.getHttpServer())
      .get('/teams')
      .set(auth())
      .expect(401);

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
    prismaMock.authToken.findUnique.mockImplementation(original!);
  });

  it('JWT đã hết hạn trả 401 trước khi truy vấn auth_tokens', async () => {
    const jwt = app.get(JwtService);
    const expiredToken = await jwt.signAsync(
      { sub: owner.id, email: owner.email },
      { expiresIn: '-10s' },
    );

    await request(app.getHttpServer())
      .get('/teams')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);

    expect(prismaMock.authToken.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('JWT còn hạn nhưng bản ghi auth_tokens đã hết hạn trả 401', async () => {
    await withAuthTokenOnce(
      {
        user_id: owner.id,
        expires_at: new Date(Date.now() - 1000),
        revoked_at: null,
        user: { ...owner, status: 'active', deleted_at: null },
      },
      async () => {
        await request(app.getHttpServer())
          .get('/teams')
          .set(auth())
          .expect(401);
      },
    );

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('token trong DB thuộc user khác với payload JWT trả 401', async () => {
    await withAuthTokenOnce(
      {
        user_id: owner.id + 1,
        expires_at: new Date(Date.now() + 60 * 60 * 1000),
        revoked_at: null,
        user: { ...owner, status: 'active', deleted_at: null },
      },
      async () => {
        await request(app.getHttpServer())
          .get('/teams')
          .set(auth())
          .expect(401);
      },
    );

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('tài khoản đã bị xóa mềm trả 401', async () => {
    await withAuthTokenOnce(
      {
        user_id: owner.id,
        expires_at: new Date(Date.now() + 60 * 60 * 1000),
        revoked_at: null,
        user: {
          ...owner,
          status: 'active',
          deleted_at: new Date(),
        },
      },
      async () => {
        await request(app.getHttpServer())
          .get('/teams')
          .set(auth())
          .expect(401);
      },
    );

    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('JWT đúng chữ ký nhưng sai cấu trúc payload trả 401', async () => {
    const jwt = app.get(JwtService);
    const malformedToken = await jwt.signAsync({
      sub: 'khong-phai-so',
      email: owner.email,
    });

    await request(app.getHttpServer())
      .get('/teams')
      .set('Authorization', `Bearer ${malformedToken}`)
      .expect(401);

    expect(prismaMock.authToken.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled();
  });
});
