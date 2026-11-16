import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { AuthCleanupService } from "./auth-cleanup.service.js";
import { MailerModule } from '@nestjs-modules/mailer';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from "./jwt-auth.guard.js";
import { OptionalJwtAuthGuard } from "./optional-jwt-auth.guard.js";

const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
    throw new Error('JWT_SECRET chưa được cấu hình');
}

@Module({
    imports: [
        MailerModule.forRoot({
            transport: {
                host: process.env.SMTP_HOST,
                port: Number(process.env.SMTP_PORT ?? 587),
                secure: process.env.SMTP_SECURE === 'true',
                auth: {
                    user: process.env.SMTP_USER,
                    pass: process.env.SMTP_PASS,
                },
            },
            defaults: {
                from: process.env.MAIL_FROM,
            },
        }),
        JwtModule.register({
            secret: jwtSecret,
            signOptions: {
                expiresIn: '1h',
            }
        })
    ],
    controllers: [AuthController],
    providers: [
        AuthService,
        AuthCleanupService,
        JwtAuthGuard,
        OptionalJwtAuthGuard,
    ],
    exports: [
        AuthService,
        JwtAuthGuard,
        OptionalJwtAuthGuard,
        JwtModule,
    ],
})
export class AuthModule {}
