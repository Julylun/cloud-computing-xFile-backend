import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";
import { RegisterDto } from "./dto/register.dto.js";
import bcrypt from "bcryptjs";
import { fromFetch } from "rxjs/fetch";

const SALT_ROUND = 10;

@Injectable()
export class AuthService {
    // PrismaService có sẵn nhờ @Global()
    constructor(private prisma: PrismaService) {}

    async register(dto: RegisterDto) {
        const password_hash = await bcrypt.hash(dto.password, SALT_ROUND);

        try {
            return await this.prisma.user.create({
                data: {
                    email: dto.email,
                    username: dto.username,
                    password_hash,
                    display_name: dto.display_name,
                },
                select: {
                    id: true,
                    email: true,
                    username: true,
                    display_name: true,
                    plan: true,
                    created_at: true,
                },
            });
        } catch (e: any) {
            if (e?.code == 'P2002') {
                // unique violation -> email hoặc username trùng
                throw new ConflictException('Email hoặc username đã được sử dụng');
            }

            throw e;
        }
    }
}