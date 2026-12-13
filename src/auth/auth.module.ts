import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { AuthCleanupService } from "./auth-cleanup.service.js";
import { JwtModule } from '@nestjs/jwt';
import { MailModule } from '../mail/mail.module.js';
import { JwtAuthGuard } from "./jwt-auth.guard.js";
import { OptionalJwtAuthGuard } from "./optional-jwt-auth.guard.js";

const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
    throw new Error('JWT_SECRET chưa được cấu hình');
}

@Module({
    imports: [
        MailModule,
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
        MailModule,
    ],
})
export class AuthModule {}
