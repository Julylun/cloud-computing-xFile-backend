import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthenticatedRequest, AuthenticatedUser } from './jwt-auth.guard.js';

type JwtPayload = {
  sub: number;
  email: string;
};

@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const [type, token] = authorization?.split(' ') ?? [];

    if (type !== 'Bearer' || !token) {
      return true;
    }

    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token);
      if (!Number.isInteger(payload.sub) || typeof payload.email !== 'string') {
        return true;
      }

      const tokenHash = createHash('sha256').update(token).digest('hex');
      const authToken = await this.prisma.authToken.findUnique({
        where: { token_hash: tokenHash },
        select: {
          user_id: true,
          expires_at: true,
          revoked_at: true,
          user: {
            select: {
              id: true,
              email: true,
              username: true,
              display_name: true,
              status: true,
              deleted_at: true,
            },
          },
        },
      });

      if (
        authToken &&
        authToken.user_id === payload.sub &&
        authToken.revoked_at === null &&
        authToken.expires_at > new Date() &&
        authToken.user.status === 'active' &&
        authToken.user.deleted_at === null
      ) {
        request.user = {
          id: authToken.user.id,
          email: authToken.user.email,
          username: authToken.user.username,
          display_name: authToken.user.display_name,
        };
      }
    } catch {
      // Bỏ qua nếu token không hợp lệ đối với route công khai
    }

    return true;
  }
}

