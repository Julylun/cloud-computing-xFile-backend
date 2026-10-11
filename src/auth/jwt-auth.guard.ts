import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../prisma/prisma.service.js";
import type { Request } from 'express';
import { createHash } from 'node:crypto';

type JwtPayload = {
    sub: number;
    email: string;
};

export type AuthenticatedUser = {
    id: number;
    email: string;
    username: string;
    display_name: string;
};

export type AuthenticatedRequest = Request & {
    user: AuthenticatedUser;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
    constructor(
        private readonly jwt: JwtService,
        private readonly prisma: PrismaService,
    ) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

        // Lấy header
        const authorization = request.headers.authorization;

        // Tách "Bearer <token>"
        const [type, token] = authorization?.split(' ') ?? [];

        if (type !== 'Bearer' || !token) {
            throw new UnauthorizedException('Thiếu access token');
        }

        let payload: JwtPayload;

        // Kiểm tra chữ ký và thời hạn JWT
        try {
            payload = await this.jwt.verifyAsync<JwtPayload>(token);
        } catch {
            throw new UnauthorizedException(
                'Access token không hợp lệ hoặc đã hết hạn',
            );
        }

        // Kiểm tra payload có đúng cấu trúc không
        if (!Number.isInteger(payload.sub) || typeof payload.email !== 'string') {
            throw new UnauthorizedException('Access token không hợp lệ');
        }

        // Hash token giống như lúc login
        const tokenHash = createHash('sha256')
                            .update(token)
                            .digest('hex');

        // Tìm token trong database
        const authToken = await this.prisma.authToken.findUnique({
            where: {
                token_hash: tokenHash,
            },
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
            !authToken ||
            authToken.user_id !== payload.sub ||
            authToken.revoked_at !== null ||
            authToken.expires_at <= new Date()
        ) {
            throw new UnauthorizedException(
                'Access token không hợp lệ hoặc đã hết hạn',
            );
        }

        // Không cho tài khoản bị khóa hoặc bị xóa tiếp tục sử dụng token
        if (
            authToken.user.status !== 'active' ||
            authToken.user.deleted_at !== null
        ) {
            throw new UnauthorizedException('Tài khoản không còn hoạt động');
        }

        // Gắn user vào request để controller sử dụng
        request.user = {
            id: authToken.user.id,
            email: authToken.user.email,
            username: authToken.user.username,
            display_name: authToken.user.display_name,
        };

        return true;
    }
}