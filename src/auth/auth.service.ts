import {
    BadRequestException,
    ConflictException,
    Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { RegisterResponseDto } from './dto/register-response.dto.js';
import { VerifyOtpDto } from './dto/verify-otp.dto.js';
import bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';
import { MailerService } from '@nestjs-modules/mailer';

const SALT_ROUND = 10;
const OTP_TTL_MS = 15 * 60 * 1000; // OTP sống 15 phút

@Injectable()
export class AuthService {
    // PrismaService có sẵn nhờ @Global()
    constructor(
        private prisma: PrismaService,
        private mailer: MailerService,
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

        return {
            id: user.id,
            email: user.email,
            status: 'active'
        }
    }

    private async sendOtp(email: string, otp: string): Promise<void> {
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
    }
}
