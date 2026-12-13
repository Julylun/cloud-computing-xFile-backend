import {
    BadRequestException,
    ConflictException,
    Injectable,
    ForbiddenException,
    NotFoundException,
    Optional,
    UnauthorizedException
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { RegisterResponseDto } from './dto/register-response.dto.js';
import { VerifyOtpDto } from './dto/verify-otp.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';
import { MailerService } from '@nestjs-modules/mailer';
import { JwtService } from '@nestjs/jwt';
import { LoginDto } from './dto/login.dto.js';
import { LoginResponseDto } from './dto/login-response.dto.js';

const SALT_ROUND = 10;
const OTP_TTL_MS = 15 * 60 * 1000; // OTP sống 15 phút
const JWT_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class AuthService {
    // PrismaService có sẵn nhờ @Global()
    constructor(
        private prisma: PrismaService,
        private mailer: MailerService,
        private jwt: JwtService,
        @Optional()
        private notificationsService?: NotificationsService,
    ) { }

    async register(dto: RegisterDto): Promise<RegisterResponseDto> {
        const password_hash = await bcrypt.hash(dto.password, SALT_ROUND);

        // Tạo mã otp 6 chữ số
        const otp = crypto
            .randomInt(0, 1_000_000)
            .toString()
            .padStart(6, '0');

        try {
            const user = await this.prisma.user.create({
                data: {
                    email: dto.email,
                    username: dto.username,
                    password_hash,
                    display_name: dto.display_name,
                    // A1: tạo luôn mã OTP xác thực email (user mới có status = pending)
                    email_verifications: {
                        create: {
                            otp,
                            verify_token: crypto.randomBytes(32).toString('hex'),
                            expires_at: new Date(Date.now() + OTP_TTL_MS),
                        },
                    },
                },
                select: {
                    id: true,
                    email: true,
                    username: true,
                    display_name: true,
                    status: true,
                },
            });

            await this.notificationsService?.createWelcomeNotification(user.id, user.display_name);
            await this.sendOtp(user.email, otp);
            return user;
        } catch (e: any) {
            if (e?.code == 'P2002') {
                // unique violation -> email hoặc username trùng
                throw new ConflictException('Email hoặc username đã được sử dụng');
            }

            throw e;
        }
    }

    async verifyOtp(email: string, dto: VerifyOtpDto) {

        // Tìm user theo email, trả về id và email
        const user = await this.prisma.user.findUnique({
            where: { email },
            select: {
                id: true,
                email: true,
                display_name: true,
            },
        });

        if (!user) {
            throw new BadRequestException(
                'Mã OTP không đúng hoặc đã hết hạn',
            );
        }

        /**
         * Lấy EmailVerification của user vừa lấy ra
         */
        const record = await this.prisma.emailVerification.findFirst({
            where: {
                user_id: user.id,
                otp: dto.otp,
                used_at: null,
                expires_at: {
                    gt: new Date(),
                },
            },
            orderBy: {
                id: 'desc',
            },
        });

        // Nếu ko láy được, khả năng otp hết hạn rồi đó
        if (!record) {
            throw new BadRequestException(
                'Mã OTP không đúng hoặc đã hết hạn',
            );
        }

        await this.prisma.$transaction([
            this.prisma.emailVerification.update({
                where: {
                    id: record.id,
                },
                data: {
                    used_at: new Date(),
                },
            }),
            this.prisma.user.update({
                where: {
                    id: user.id,
                },
                data: {
                    status: 'active',
                }
            })
        ]);

        await this.notificationsService?.createWelcomeNotification(user.id, user.display_name);

        return {
            id: user.id,
            email: user.email,
            status: 'active'
        }
    }

    private async sendOtp(email: string, otp: string): Promise<void> {
        try {
            await this.mailer.sendMail({
                to: email,
                subject: 'Mã xác thực tài khoản Sheets',
                text: `Mã OTP của bạn là ${otp}. Mã có hiệu lực trong 15 phút.`,
                html: `
                    <h2>Xác thực tài khoản Sheets</h2>

                    <p>Mã OTP của bạn là:</p>

                    <p style="
                        font-size: 28px;
                        font-weight: bold;
                        letter-spacing: 5px;
                    ">
                        ${otp}
                    </p>

                    <p>Mã có hiệu lực trong 15 phút.</p>
                    <p>Nếu bạn không đăng ký tài khoản, hãy bỏ qua email này.</p>
                `,
            });
        } catch (error: any) {
            console.warn(`[Mailer Warning] Chưa thể gửi email tới ${email}: ${error?.message}`);
            console.log(`\n==================================================`);
            console.log(`🔑 [DEV OTP] MÃ OTP CỦA ${email} LÀ: ${otp}`);
            console.log(`==================================================\n`);
        }
    }

    private hashResetOtp(userId: number, otp: string): string {
        return crypto
            .createHash('sha256')
            .update(`${userId}:${otp}`)
            .digest('hex');
    }

    async forgotPassword(email: string): Promise<{ message: string; email: string }> {
        const normalizedEmail = email.trim().toLowerCase();
        const user = await this.prisma.user.findUnique({
            where: { email: normalizedEmail },
            select: {
                id: true,
                email: true,
                status: true,
            },
        });

        if (!user) {
            throw new NotFoundException('Không tìm thấy tài khoản với email này');
        }

        if (user.status === 'banned') {
            throw new ForbiddenException('Tài khoản đã bị khóa');
        }

        // Tạo mã OTP 6 chữ số
        const otp = crypto
            .randomInt(0, 1_000_000)
            .toString()
            .padStart(6, '0');

        const token_hash = this.hashResetOtp(user.id, otp);
        const expires_at = new Date(Date.now() + OTP_TTL_MS);

        // Hủy các OTP quên mật khẩu cũ của user này
        await this.prisma.passwordResetToken.deleteMany({
            where: {
                user_id: user.id,
            },
        });

        await this.prisma.passwordResetToken.create({
            data: {
                user_id: user.id,
                token_hash,
                otp,
                expires_at,
            },
        });

        await this.sendResetPasswordOtp(user.email, otp);

        return {
            message: 'Mã OTP đặt lại mật khẩu đã được gửi đến email của bạn',
            email: user.email,
        };
    }

    async verifyResetOtp(email: string, otp: string): Promise<{ valid: boolean; message: string; email: string }> {
        const normalizedEmail = email.trim().toLowerCase();
        const user = await this.prisma.user.findUnique({
            where: { email: normalizedEmail },
            select: {
                id: true,
                email: true,
                status: true,
            },
        });

        if (!user) {
            throw new BadRequestException('Mã OTP không đúng hoặc đã hết hạn');
        }

        if (user.status === 'banned') {
            throw new ForbiddenException('Tài khoản đã bị khóa');
        }

        const token_hash = this.hashResetOtp(user.id, otp);
        const record = await this.prisma.passwordResetToken.findFirst({
            where: {
                user_id: user.id,
                token_hash,
                used_at: null,
                expires_at: {
                    gt: new Date(),
                },
            },
            orderBy: {
                id: 'desc',
            },
        });

        if (!record) {
            throw new BadRequestException('Mã OTP không đúng hoặc đã hết hạn');
        }

        return {
            valid: true,
            message: 'Mã OTP hợp lệ',
            email: user.email,
        };
    }

    async resetPassword(email: string, dto: ResetPasswordDto): Promise<{ message: string }> {
        if (dto.confirm_password && dto.new_password !== dto.confirm_password) {
            throw new BadRequestException('Mật khẩu xác nhận không trùng khớp với mật khẩu mới');
        }

        const normalizedEmail = email.trim().toLowerCase();
        const user = await this.prisma.user.findUnique({
            where: { email: normalizedEmail },
            select: {
                id: true,
                email: true,
                status: true,
            },
        });

        if (!user) {
            throw new BadRequestException('Mã OTP không đúng hoặc đã hết hạn');
        }

        if (user.status === 'banned') {
            throw new ForbiddenException('Tài khoản đã bị khóa');
        }

        const token_hash = this.hashResetOtp(user.id, dto.otp);
        const record = await this.prisma.passwordResetToken.findFirst({
            where: {
                user_id: user.id,
                token_hash,
                used_at: null,
                expires_at: {
                    gt: new Date(),
                },
            },
            orderBy: {
                id: 'desc',
            },
        });

        if (!record) {
            throw new BadRequestException('Mã OTP không đúng hoặc đã hết hạn');
        }

        const password_hash = await bcrypt.hash(dto.new_password, SALT_ROUND);

        await this.prisma.$transaction([
            this.prisma.passwordResetToken.update({
                where: { id: record.id },
                data: { used_at: new Date() },
            }),
            this.prisma.user.update({
                where: { id: user.id },
                data: {
                    password_hash,
                    ...(user.status === 'pending' ? { status: 'active' } : {}),
                },
            }),
            this.prisma.authToken.updateMany({
                where: {
                    user_id: user.id,
                    revoked_at: null,
                },
                data: {
                    revoked_at: new Date(),
                },
            }),
        ]);

        return {
            message: 'Đặt lại mật khẩu thành công. Các phiên đăng nhập cũ đã được thu hồi. Vui lòng đăng nhập với mật khẩu mới.',
        };
    }

    private async sendResetPasswordOtp(email: string, otp: string): Promise<void> {
        try {
            await this.mailer.sendMail({
                to: email,
                subject: 'Mã xác nhận đặt lại mật khẩu Sheets',
                text: `Mã OTP đặt lại mật khẩu của bạn là ${otp}. Mã có hiệu lực trong 15 phút.`,
                html: `
                    <h2>Đặt lại mật khẩu Sheets</h2>

                    <p>Bạn nhận được email này vì đã có yêu cầu đặt lại mật khẩu cho tài khoản liên kết với ${email}.</p>
                    <p>Mã OTP của bạn là:</p>

                    <p style="
                        font-size: 28px;
                        font-weight: bold;
                        letter-spacing: 5px;
                        color: #1976d2;
                    ">
                        ${otp}
                    </p>

                    <p>Mã có hiệu lực trong 15 phút.</p>
                    <p>Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.</p>
                `,
            });
        } catch (error: any) {
            console.warn(`[Mailer Warning] Chưa thể gửi email tới ${email}: ${error?.message}`);
            console.log(`\n==================================================`);
            console.log(`🔑 [DEV OTP] MÃ OTP QUÊN MẬT KHẨU CỦA ${email} LÀ: ${otp}`);
            console.log(`==================================================\n`);
        }
    }

    /**
     * Dọn dẹp các mã OTP đặt lại mật khẩu đã hết hạn (quá 15 phút) hoặc đã sử dụng khỏi database.
     */
    async cleanupExpiredOtps(): Promise<number> {
        const result = await this.prisma.passwordResetToken.deleteMany({
            where: {
                OR: [
                    {
                        expires_at: {
                            lt: new Date(),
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
        return result.count;
    }

    async login(dto: LoginDto): Promise<LoginResponseDto> {

        // tìm user theo email
        const user = await this.prisma.user.findUnique({
            where: {
                email: dto.email,
            },
            select: {
                id: true,
                email: true,
                username: true,
                display_name: true,
                password_hash: true,
                status: true,
            },
        });

        if (!user) {
            throw new UnauthorizedException(
                'Email hoặc mật khẩu không đúng',
            );
        }

        // check password từ req với password_hash trong db
        const passwordCorrect = await bcrypt.compare(
            dto.password,
            user.password_hash,
        );

        // nếu ko khớp với password_hash trong db thì trả về lỗi
        if (!passwordCorrect) {
            throw new UnauthorizedException(
                'Email hoặc mật khẩu không đúng',
            );
        }

        // Nếu người dùng chưa xác thực email thì trả về lỗi
        if (user.status === 'pending') {
            throw new ForbiddenException(
                'Tài khoản chưa xác thực email',
            );
        }

        // nếu người dùng bị ban thì lo mà chịu
        if (user.status === 'banned') {
            throw new ForbiddenException(
                'Tài khoản đã bị khóa',
            );
        }

        // tạo access_token với 2 claim là userid và email
        const access_token = await this.jwt.signAsync({
            sub: user.id,
            email: user.email,
        });

        // băm cái access_token vừa mới tạo
        const token_hash = crypto
            .createHash('sha256')
            .update(access_token)
            .digest('hex');

        // Lưu hash token vào database, sống trong 1 giờ
        await this.prisma.authToken.create({
            data: {
                user_id: user.id,
                token_hash,
                expires_at: new Date(Date.now() + JWT_TTL_MS),
            },
        });

        return {
            access_token,
            user: {
                id: user.id,
                email: user.email,
                username: user.username,
                display_name: user.display_name,
            },
        };
    }
}
