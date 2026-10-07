# Hướng dẫn NestJS cho người mới

> Tài liệu này dành cho bạn **chưa biết NestJS** nhưng sắp làm dự án **Sheets**.
> Đọc hết file này thì hiểu framework này hoạt động thế nào và code của dự án Sheets nên viết ra sao.
>
> **Stack dự án Sheets:** NestJS 12 + TypeScript 6 (ESM) + Prisma 7 + PostgreSQL (Neon) + Vitest

---

## Mục lục

1. [NestJS là gì](#1-nestjs-là-gì)
2. [Cách NestJS xử lý một request](#2-cách-nestjs-xử-lý-một-request)
3. [Module](#3-module)
4. [Controller](#4-controller)
5. [Provider và Service](#5-provider-và-service)
6. [Dependency Injection](#6-dependency-injection)
7. [DTO và Validation](#7-dto-và-validation)
8. [Exception và Filter](#8-exception-và-filter)
9. [Guard, Interceptor, Pipe](#9-guard-interceptor-pipe)
10. [Vòng đời ứng dụng](#10-vòng-đời-ứng-dụng)
11. [Dependency Injection trong Prisma](#11-dependency-injection-trong-prisma)
12. [Cấu trúc thư mục đề xuất cho Sheets](#12-cấu-trúc-thư-mục-đề-xuất-cho-sheets)
13. [Các thứ hay gặp lỗi](#13-các-thứ-hay-gặp-lỗi)
14. [Bảng tra nhanh decorator](#14-bảng-tra-nhanh-decorator)
15. [Tài liệu chính thức](#15-tài-liệu-chính-thức)

---

## 1. NestJS là gì?

NestJS là framework backend NodeJS, **viết bằng TypeScript**, theo kiến trúc **Layered Architecture**.

Nghe thì mông lung, hãy hiểu đơn giản thế này: Express thuần làm một việc lớn — nhận request, xử lý, trả response — tất cả nằm chung trong một hàm. Khi dự án lớn lên, code trở thành một đống hỗn độn.

NestJS **tách ra 3 tầng rõ ràng**:

```
Request → Controller → Service → Prisma → Database
            (HTTP)     (Logic)    (SQL)
```

| Tầng | File đặt tên | Nhiệm vụ | Quy tắc |
| --- | --- | --- | --- |
| **Controller** | `*.controller.ts` | Nhận HTTP request, trả HTTP response | **Không** chứa logic nghiệp vụ |
| **Service** | `*.service.ts` | Logic nghiệp vụ, gọi database | **Không** biết HTTP là gì |
| **Module** | `*.module.ts` | Gom các provider lại với nhau | Khai báo dependency |

**Điểm mấu chốt:** Controller chỉ "dịch" từ HTTP sang lời gọi hàm, và dịch ngược lại. Mọi thức khác nằm ở Service. Nhờ vậy bạn có thể **test phần logic mà không cần HTTP**, và **đổi database mà không sửa logic**.

---

## 2. Cách NestJS xử lý một request

Ví dụ bạn muốn `GET /api/users/123`.

**Bước 1 — Đăng ký route trong Controller:**

```ts
@Controller('api/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.findOne(id);   // trả về Promise → tự động thành JSON
  }
}
```

Phân tích:
- `@Controller('api/users')` → tiền tố `/api/users`
- `@Get(':id')` → `GET /api/users/123` với `123` là tham số
- Nếu `@Controller()` rỗng thì đường dẫn là `/123`

**Bước 2 — Service xử lý:**

```ts
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findOne(id: number) {
    return this.prisma.user.findUnique({ where: { id } });
  }
}
```

**Bước 3 — Nest tự động hoá:**
- Nếu Service trả về `null`/`undefined` → tự động trả **404**
- Nếu Service **throw** `NotFoundException` → tự động trả **404** với body `{ statusCode: 404, message: '...' }`
- Nếu Service trả object/array → **serialize thành JSON**

Nghĩa là bạn **không cần** `res.json(...)` hay `res.status(404).send(...)` như Express thuần.

---

## 3. Module

Module là "hộp" chứa các Controller, Service, Provider của một tính năng.

```ts
// users.module.ts
import { Module } from '@nestjs/common';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [UsersController],   // các controller thuộc module này
  providers: [UsersService],        // các service/provider thuộc module này
  exports: [UsersService],          // cho module khác dùng được
})
export class UsersModule {}
```

**Điểm hay của NestJS:** dùng `imports`/`exports` để chia sẻ service giữa các module, nhưng Nest tự lo phần phụ thuộc — không cần viết tay.

```ts
@Module({
  imports: [UsersModule],   // lấy UsersService từ đây
  controllers: [PostsController],
  providers: [PostsService],
})
export class PostsModule {}
```

**Có 2 loại module:**

| Loại | Cách khai | Khi nào dùng |
| --- | --- | --- |
| **Module thường** | `exports: [X]` | Tính năng (users, files, links...) |
| **Module global** | `@Global()` | Chỉ dùng cho Prisma / Config — không cần `imports` ở mọi nơi |

---

## 4. Controller

```ts
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  // GET /files
  @Get()
  findAll() {
    return this.filesService.findAll();
  }

  // GET /files/:id
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.filesService.findOne(id);
  }

  // POST /files
  @Post()
  create(@Body() dto: CreateFileDto) {
    return this.filesService.create(dto);
  }

  // PATCH /files/:id
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateFileDto) {
    return this.filesService.update(id, dto);
  }

  // DELETE /files/:id
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.filesService.remove(id);
  }
}
```

**Các decorator hay gặp:**

| Decorator | Ý nghĩa |
| --- | --- |
| `@Get()` `@Post()` `@Put()` `@Patch()` `@Delete()` | HTTP method |
| `@Param('id')` | Lấy tham số từ URL (`/files/123` → `id = '123'`) |
| `@Query('page')` | Lấy query string (`?page=2`) |
| `@Body()` | Lấy body của request |
| `@Headers('authorization')` | Lấy header |
| `@Ip()` | Lấy IP của client |

**Thứ tự khai báo route quan trọng!** Route tĩnh phải khai trước route động, nếu không NestJS sẽ báo lỗi `No matching route found`. Ví dụ sai:

```ts
@Get(':id')      // ❌ đặt trước → nuốt luôn "stats"
findOne() {}

@Get('stats')    // ❌ không bao giờ chạy được
stats() {}
```

Cách đúng: đặt `@Get('stats')` **trên** `@Get(':id')`.

---

## 5. Provider và Service

Trong NestJS, **mọi thứ có thể inject** đều gọi là "provider". Service chỉ là loại provider phổ biến nhất.

```ts
@Injectable()   // BẮT BUỘC — đánh dấu class này được Nest quản lý
export class FilesService {
  findAll() {
    return [{ id: 1, name: 'a.pdf' }];
  }
}
```

Không có `@Injectable()` thì Nest sẽ báo lỗi khi boot: *"can't resolve dependencies of FilesService"*.

**Lưu ý về `@Injectable()` và việc dùng `this`:** NestJS tạo **một instance duy nhất** cho mỗi provider và dùng lại suốt app (singleton pattern). Nhờ vậy có thể lưu state tạm trong service mà không sợ mất, ví dụ cache:

```ts
@Injectable()
export class FilesService {
  private cache = new Map<string, File>();   // tồn tại suốt vòng đời app
}
```

---

## 6. Dependency Injection

Đây là **tính năng quan trọng nhất** của NestJS — và cũng là thứ bạn sẽ dùng nhiều nhất.

**Ý tưởng:** bạn không tự `new` service trong service. Bạn khai báo "tôi cần cái này", Nest tự đưa vào.

```ts
// ❌ Cách không dùng DI (không tốt)
export class FilesService {
  private prisma = new PrismaClient();
}

// ✅ Cách dùng DI (đúng chuẩn NestJS)
@Injectable()
export class FilesService {
  constructor(private readonly prisma: PrismaService) {}
}
```

**Cơ chế hoạt động:**

1. Bạn khai `@Module({ providers: [PrismaService, FilesService] })`
2. Khi Nest thấy `FilesService` cần `PrismaService`, nó tự tìm trong `providers` của module đó
3. Tạo `PrismaService` trước, rồi truyền vào constructor của `FilesService`
4. Nếu `PrismaService` chưa có trong `providers` → lỗi khi boot

**Lợi ích lớn nhất — test dễ:**

```ts
// Test service mà KHÔNG cần database thật
const module = await Test.createTestingModule({
  controllers: [FilesController],
  providers: [
    FilesService,
    { provide: PrismaService, useValue: mockPrisma },  // thay bằng mock
  ],
}).compile();
```

---

## 7. DTO và Validation

**DTO (Data Transfer Object)** = class định nghĩa hình dạng dữ liệu đầu vào.

```ts
// users/dto/create-user.dto.ts
import { IsEmail, IsString, MinLength } from 'class-validator';

export class CreateUserDto {
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email!: string;

  @IsString()
  @MinLength(3, { message: 'Username tối thiểu 3 ký tự' })
  username!: string;

  @IsString()
  @MinLength(8, { message: 'Mật khẩu tối thiểu 8 ký tự' })
  password!: string;
}
```

**Decorator validation** (từ package `class-validator`):

| Decorator | Ý nghĩa |
| --- | --- |
| `@IsString()` | Phải là chuỗi |
| `@IsEmail()` | Phải là email hợp lệ |
| `@IsInt()` `@Min()` `@Max()` | Số nguyên trong khoảng |
| `@MinLength(n)` `@MaxLength(n)` | Độ dài chuỗi |
| `@IsOptional()` | Không bắt buộc (undefined/null được) |
| `@IsEnum(SomeEnum)` | Phải là 1 giá trị trong enum |
| `@IsBoolean()` | true/false |
| `@Matches(/regex/)` | Khớp biểu thức chính quy |
| `@ArrayMinSize(n)` | Mảng tối thiểu n phần tử |

**⚠️ Bắt buộc phải bật ValidationPipe ở main.ts**, nếu không decorator ở trên là vô nghĩa:

```ts
// main.ts
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,              // tự xoá field không khai báo trong DTO (bảo mật!)
    transform: true,              // tự ép kiểu string → number theo kiểu trong DTO
    forbidNonWhitelisted: true,   // throw lỗi nếu gửi field lạ
  }));
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
```

**Vì sao `whitelist: true` quan trọng?** Nếu không có nó, client có thể gửi thêm field không mong muốn vào body (mass assignment). `forbidNonWhitelisted: true` thậm chí trả lỗi 400 ngay.

**Partial update dùng `PartialType`:**

```ts
// users/dto/update-user.dto.ts
import { PartialType } from '@nestjs/mapped-types';

export class UpdateUserDto extends PartialType(CreateUserDto) {}
```

`PartialType` tự động biến mọi field thành `@IsOptional()`.

---

## 8. Exception và Filter

**Luật vàng: Service chỉ được throw exception, không được `return` lỗi.**

```ts
// ✅ Cách đúng
async findOne(id: number) {
  const user = await this.prisma.user.findUnique({ where: { id } });
  if (!user) {
    throw new NotFoundException(`Không tìm thấy user ${id}`);
  }
  return user;
}
```

**Các exception có sẵn của NestJS:**

| Exception | HTTP Status |
| --- | --- |
| `BadRequestException` | 400 |
| `UnauthorizedException` | 401 — chưa đăng nhập / token sai |
| `ForbiddenException` | 403 — đã đăng nhập nhưng không đủ quyền |
| `NotFoundException` | 404 |
| `ConflictException` | 409 — email đã tồn tại |
| `PayloadTooLargeException` | 413 — file quá hạn mức |
| `TooManyRequestsException` | 429 — guest spam quá nhiều |

**Không tự tạo lỗi HTTP trong Service.** Nếu Service biết mã lỗi HTTP thì nó đã phụ thuộc HTTP → phá vỡ kiến trúc.

**Trường hợp đặc biệt của Prisma:** nên bắt lỗi `PrismaClientKnownRequestError` rồi đổi thành exception phù hợp:

```ts
import { Prisma } from '../generated/prisma/client.js';

try {
  await this.prisma.user.create({ data });
} catch (e) {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    throw new ConflictException('Email hoặc username đã được dùng');
  }
  throw e;
}
```

Mã lỗi Prisma hay gặp:

| Mã | Ý nghĩa | Nên trả |
| --- | --- | --- |
| `P2002` | Vi phạm unique constraint | 409 Conflict |
| `P2025` | Record không tồn tại | 404 Not Found |
| `P2003` | Vi phạm foreign key | 400 Bad Request |
| `P2034` | Transaction conflict | 409 Conflict |

---

## 9. Guard, Interceptor, Pipe

Đây là ba khái niệm hay bị nhầm lẫn nhất. Phân biệt bằng câu hỏi **"chạy ở thời điểm nào"**:

```
Request
   │
   ├─▶ MIDDLEWARE          → Guard        → Interceptor (trước)
   │                          (kiểm tra quyền)      │
   │                                                  │
   │   ┌──────────────────────────────────────────┐  │
   │   │   Pipe → Controller → Service → Database │  │
   │   └──────────────────────────────────────────┘  │
   │                                                  │
   │                              Interceptor (sau)  ◀┘
Response
```

| Khái niệm | Chạy khi nào | Dùng để làm gì | Trả về |
| --- | --- | --- | --- |
| **Guard** | Trước controller | **Kiểm tra quyền** (401/403) | `boolean` |
| **Pipe** | Trước controller | **Biến đổi/validate** input | Giá trị đã xử lý |
| **Interceptor** | Bọc quanh controller | **Log, bắt lỗi, cache, timeout** | `Observable` |
| **Middleware** | Trước tất cả | Xử lý request thô (body parser, CORS) | — |

**Guard — dùng cho xác thực.** Đây là thứ quan trọng nhất với dự án Sheets:

```ts
// auth/guards/jwt-auth.guard.ts
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = request.headers.authorization?.replace('Bearer ', '');

    if (!token) throw new UnauthorizedException();

    request.user = await this.authService.verifyToken(token);
    return true;   // true = cho qua, false = 403
  }
}
```

Dùng cho **cả controller** hoặc **từng route**:

```ts
@Controller('links')
export class LinksController {
  @UseGuards(JwtAuthGuard)              // áp dụng cho cả controller
  @Post()
  create() {}

  @Get('public-preview')                // route này KHÔNG cần auth
  publicPreview() {}

  @UseGuards(JwtAuthGuard)              // chỉ route này cần auth
  @Get('my-links')
  myLinks() {}
}
```

**Pipe — biến đổi/kiểm tra input:**

```ts
@Get(':id')
findOne(@Param('id', ParseIntPipe) id: number) {}   // ép "123" → 123, sai thì 400

@Post()
create(@Body(new ValidationPipe({ ... })) dto: CreateLinkDto) {}
```

**Interceptor — log thời gian xử lý (rất hợp cho đồ án để khoe):**

```ts
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const start = Date.now();
    return next.handle().pipe(
      tap(() => console.log(`${Date.now() - start}ms`)),
    );
  }
}
```

---

## 10. Vòng đời ứng dụng

NestJS gọi các method đặc biệt trong provider/service theo thứ tự:

```ts
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();     // chạy khi app khởi động
  }

  async onModuleDestroy() {
    await this.$disconnect();  // chạy khi app tắt (Ctrl+C, deploy...)
  }
}
```

Các hook khác: `onApplicationBootstrap()`, `onApplicationShutdown()`, `beforeApplicationShutdown()`.

⚠️ **Lưu ý riêng cho Prisma 7:** Prisma 7 đã **xoá** `beforeExit`, và `onModuleInit` chỉ chạy khi app khởi động — nếu app idle lâu, connection có thể bị Neon đóng. Nên dùng driver adapter `@prisma/adapter-pg` (tự quản lý pool).

---

## 11. Dependency Injection trong Prisma

Đây là phần **cụ thể cho dự án Sheets**.

### 11.1 Tạo PrismaService

```ts
// prisma/prisma.service.ts
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    // Prisma 7 BẮT BUỘC phải dùng driver adapter
    super({
      adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL']! }),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```

### 11.2 Tạo PrismaModule — `@Global()` để không phải import ở mọi module

```ts
// prisma/prisma.module.ts
import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Global()      // ← điểm mấu chốt
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
```

```ts
// app.module.ts
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

Giờ **mọi service** đều inject được `PrismaService` mà không cần khai báo `imports`.

### 11.3 Dùng trong service

```ts
@Injectable()
export class LinksService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: number, dto: CreateLinkDto) {
    return this.prisma.link.create({
      data: {
        owner_id: userId,
        slug: dto.slug,
        title: dto.title,
        access_mode: dto.access_mode,
      },
      include: { link_files: { include: { file: true } } },
    });
  }
}
```

### 11.4 Vài mẹo Prisma nên biết

```ts
// Lấy nhiều quan hệ lồng nhau
await prisma.link.findMany({ include: { owner: true, link_files: { include: { file: true } } } });

// Transaction — hoặc tất cả thành công, hoặc rollback hết
await prisma.$transaction([
  prisma.file.create({ data: fileData }),
  prisma.user.update({ where: { id }, data: { storage_used_bytes: { increment: size } } }),
]);

// Transaction dạng callback (dùng khi cần logic giữa các bước)
await prisma.$transaction(async (tx) => {
  const link = await tx.link.create({ data: linkData });
  await tx.linkFile.createMany({ data: files.map(f => ({ link_id: link.id, file_id: f.id })) });
});

// Tìm theo điều kiện động — tránh ghép chuỗi SQL thủ công
const links = await prisma.link.findMany({
  where: { owner_id: userId, status: 'active', deleted_at: null },
  orderBy: { created_at: 'desc' },
  take: 20,
  skip: 40,          // phân trang
});

// Chống SQL injection khi dùng raw
await prisma.$queryRaw`SELECT * FROM links WHERE slug = ${slug}`;
```

### 11.5 ⚠️ Về `BigInt` và JSON

Cột `size_bytes` và `storage_used_bytes` là `BigInt` (kiểu `bigint` trong JS). **JSON.stringify không serialize được BigInt** → NestJS sẽ ném lỗi `TypeError: Do not know how to serialize a BigInt`.

Cách xử lý an toàn:

```ts
// dto/response-files.ts
export class FileDto {
  id!: number;
  original_name!: string;
  size_bytes!: string;      // trả về dạng string

  static from(file: File) {
    return { ...file, size_bytes: file.size_bytes.toString() };
  }
}
```

---

## 12. Cấu trúc thư mục đề xuất cho Sheets

```
src/
├── main.ts                    ← cấu hình ValidationPipe, CORS
├── app.module.ts              ← gom module
├── generated/prisma/          ← Prisma Client (tự sinh, KHÔNG sửa)
│
├── prisma/
│   ├── prisma.module.ts       ← @Global()
│   └── prisma.service.ts      ← extends PrismaClient + driver adapter
│
├── common/
│   ├── decorators/            ← @CurrentUser(), @Public()
│   ├── guards/                ← JwtAuthGuard, LinkAccessGuard
│   ├── filters/               ← PrismaExceptionFilter
│   └── interceptors/          ← LoggingInterceptor
│
└── modules/
    ├── auth/
    │   ├── auth.module.ts
    │   ├── auth.controller.ts      ← POST /auth/register, /auth/login
    │   ├── auth.service.ts
    │   ├── strategies/jwt.strategy.ts
    │   └── dto/
    │       ├── register.dto.ts
    │       ├── login.dto.ts
    │       └── forgot-password.dto.ts
    │
    ├── files/                 ← B1/B2: upload, download
    │   ├── files.module.ts
    │   ├── files.controller.ts
    │   ├── files.service.ts
    │   └── dto/
    │
    ├── links/                 ← B1/B2, C1–C6
    │   ├── links.module.ts
    │   ├── links.controller.ts
    │   ├── links.service.ts
    │   └── dto/
    │
    └── teams/                 ← D1–D6
        ├── teams.module.ts
        ├── teams.controller.ts
        ├── teams.service.ts
        └── dto/
```

**Quy ước đặt tên file:**

| Loại | Tên file |
| --- | --- |
| Controller | `users.controller.ts` |
| Service | `users.service.ts` |
| Module | `users.module.ts` |
| DTO | `create-user.dto.ts`, `update-user.dto.ts` |
| Guard | `jwt-auth.guard.ts` |

**Quy ước tên route trong dự án Sheets:**

| Method | Đường dẫn | Mã tính năng |
| --- | --- | --- |
| `POST` | `/auth/register` | A1 |
| `POST` | `/auth/login` | A1 |
| `POST` | `/auth/forgot-password` | A2 |
| `PATCH` | `/users/me` | A3 |
| `PATCH` | `/users/me/password` | A4 |
| `POST` | `/files` | B1/B2 |
| `GET` | `/files/:id` | B1 |
| `POST` | `/links` | B1/B2 |
| `PATCH` | `/links/:id/security` | C1 |
| `DELETE` | `/links/:id` | C2 |
| `GET` | `/s/:slug` | Truy cập link chia sẻ |

---

## 13. Các thứ hay gặp lỗi

### 13.1 "Nest can't resolve dependencies of the X (?)"

Service của bạn cần một dependency mà Nest không tìm thấy. Kiểm tra 3 thứ:

1. Class đó có `@Injectable()` không?
2. Class đó có nằm trong `providers` của module không?
3. Class đó có nằm trong `exports` của module nó thuộc về không?

### 13.2 "TS2307: Cannot find module './x.js'"

Dự án dùng **ESM** (`"type": "module"`), nên import phải có **đuôi `.js`** dù file nguồn là `.ts`:

```ts
import { UsersService } from './users.service.js';   // ✅
import { UsersService } from './users.service';     // ❌ không tìm thấy
```

### 13.3 Decorator validation không chạy

Thiếu `app.useGlobalPipes(new ValidationPipe(...))` trong `main.ts`. DTO chỉ là class rỗng nếu không bật pipe.

### 13.4 `process.env.DATABASE_URL` là `undefined`

App Nest **không tự load file `.env`**. Phải cài `@nestjs/config` và thêm vào `app.module.ts`:

```ts
ConfigModule.forRoot({ isGlobal: true })
```

(Lưu ý: Prisma CLI thì tự load `.env` qua [prisma7.config.ts](prisma7.config.ts), nên `npx prisma migrate` chạy được nhưng app thì không — đây là chỗ hay gây nhầm nhất.)

### 13.5 Circular dependency giữa 2 service

Ví dụ `UsersService` cần `LinksService` và ngược lại. Cách sửa dùng `forwardRef`:

```ts
@Injectable()
export class UsersService {
  constructor(@Inject(forwardRef(() => LinksService)) private links: LinksService) {}
}
```

Tốt hơn: tách logic chung ra service thứ ba, hoặc dùng `EventEmitter2`.

### 13.6 Quên import extension trong test

```ts
import { AppModule } from '../src/app.module.js';   // ✅
```

### 13.7 Trả về object có `BigInt` → lỗi JSON

Xem mục [11.5](#115-️-về-bigint-và-json).

---

## 14. Bảng tra nhanh decorator

```ts
@Controller('links')       // tiền tố đường dẫn
export class LinksController {

  // ── HTTP methods ──────────────────────────────────
  @Get()  @Post()  @Put()  @Patch()  @Delete()  @All()

  // ── Lấy dữ liệu từ request ───────────────────────
  @Param('id')                    // từ URL
  @Param()                        // tất cả param
  @Body()                         // từ body
  @Query('page')                  // từ query string
  @Headers('authorization')       // từ header
  @Ip()                           // IP client
  @Session()                      // session (nếu bật express-session)

  // ── Thêm hành vi ─────────────────────────────────
  @UseGuards(JwtAuthGuard)        // bắt buộc đăng nhập
  @UseGuards(JwtAuthGuard, RolesGuard)   // nhiều guard
  @SetMetadata('roles', ['admin'])         // gắn metadata cho guard/reflector
  @HttpCode(HttpStatus.NO_CONTENT)         // đổi mã 200 thành 204
  @Header('X-Total', '100')                // thêm header
  @Redirect('https://...', 302)            // chuyển hướng
  @UseInterceptors(LoggingInterceptor)
  @UsePipes(ValidationPipe)
  @DefaultValue(10)                        // giá trị mặc định cho @Query
  @SerializeOptions({      // tắt BẮT buộc khi phân trang lớn
    strategy: 'excludeAll',
  })
}
```

**Cài đặt các package sẽ cần dùng:**

| Package | Dùng cho |
| --- | --- |
| `@nestjs/config` | Load `.env`, validate config |
| `@nestjs/jwt` + `passport-jwt` | Xác thực JWT (A1–A4) |
| `@nestjs/passport` | Framework Passport |
| `class-validator` + `class-transformer` | Validate DTO |
| `@nestjs/multer` + `multer` | Upload file (B1/B2) |
| `@nestjs/serve-static` | Phục vụ file tĩnh |
| `@nestjs/throttler` | Giới hạn request rate (chống guest spam — B2) |
| `@nestjs/schedule` | Cron job (quét link hết hạn — C5) |

---

## 15. Tài liệu chính thức

| Chủ đề | Link |
| --- | --- |
| Trang chủ | https://docs.nestjs.com |
| Modules | https://docs.nestjs.com/modules |
| Controllers | https://docs.nestjs.com/controllers |
| Providers & DI | https://docs.nestjs.com/fundamentals/injection-scopes |
| Guards | https://docs.nestjs.com/guards |
| Interceptors | https://docs.nestjs.com/interceptors |
| Pipes | https://docs.nestjs.com/pipes |
| Exception filters | https://docs.nestjs.com/exception-filters |
| **Prisma 7 + NestJS** | https://docs.nestjs.com/recipes/prisma |
| Prisma docs | https://www.prisma.io/docs |

---

## Phụ lục: Cheat sheet cho dự án Sheets

```ts
// ── Tạo module mới: copy block này ──────────────────
@Injectable()
export class XxxService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.xxx.findMany();
  }

  async findOne(id: number) {
    const result = await this.prisma.xxx.findUnique({ where: { id } });
    if (!result) throw new NotFoundException(`Không tìm thấy ${id}`);
    return result;
  }

  async create(userId: number, dto: CreateXxxDto) {
    return this.prisma.xxx.create({ data: { ...dto, owner_id: userId } });
  }

  async remove(id: number) {
    await this.findOne(id);
    await this.prisma.xxx.delete({ where: { id } });
  }
}
```

**Checklist trước khi commit code dự án Sheets:**

- [ ] Controller không chứa logic nghiệp vụ
- [ ] Service không `import` từ `@nestjs/common` các HTTP-specific
- [ ] DTO có validation decorators
- [ ] Dùng `throw new XxxException()` thay vì `return { error }`
- [ ] Dùng `forwardRef` hoặc tách service nếu circular
- [ ] File nào cũng import kèm đuôi `.js`
- [ ] `npx tsc --noEmit` không báo lỗi
- [ ] `npm run lint` không báo lỗi