import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { PrismaService } from '../prisma/prisma.service.js';
import { FilesService } from './files.service.js';

describe('FilesService', () => {
  const userId = 7;
  const originalUploadDirectory = process.env.UPLOAD_DIR;

  let uploadRoot: string;
  let service: FilesService;
  let prisma: {
    file: { create: ReturnType<typeof vi.fn> };
    user: { update: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    uploadRoot = await mkdtemp(join(tmpdir(), 'files-service-'));
    process.env.UPLOAD_DIR = uploadRoot;

    prisma = {
      file: {
        // Trả về record giống Prisma sau khi tạo metadata file.
        create: vi.fn(async ({ data }) => ({
          id: 1,
          ...data,
          created_at: new Date('2026-01-01T00:00:00.000Z'),
        })),
      },
      user: {
        update: vi.fn(async () => ({ id: userId })),
      },
      // Chạy các Promise trong transaction mà không kết nối database thật.
      $transaction: vi.fn(async (operations: Promise<unknown>[]) =>
        Promise.all(operations),
      ),
    };

    service = new FilesService(
      prisma as unknown as PrismaService,
    );
  });

  afterEach(async () => {
    await rm(uploadRoot, { recursive: true, force: true });
  });

  afterAll(() => {
    if (originalUploadDirectory === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = originalUploadDirectory;
    }
  });

  it('lưu một file và xóa thư mục tạm', async () => {
    const temporaryDirectory = join(uploadRoot, '.tmp', 'single-file');
    const temporaryPath = join(temporaryDirectory, 'temporary-id');
    const content = Buffer.from('hello file');

    await mkdir(temporaryDirectory, { recursive: true });
    await writeFile(temporaryPath, content);

    const result = await service.create(
      userId,
      { upload_type: 'file' },
      [
        createUploadedFile({
          path: temporaryPath,
          destination: temporaryDirectory,
          originalName: 'hello.txt',
          mimeType: 'text/plain',
          size: content.length,
        }),
      ],
    );

    const savedPath = join(uploadRoot, ...result.storage_key.split('/'));

    expect(result.original_name).toBe('hello.txt');
    expect(result.mime_type).toBe('text/plain');
    expect(await readFile(savedPath)).toEqual(content);
    await expect(access(temporaryDirectory)).rejects.toThrow();
    expect(prisma.file.create).toHaveBeenCalledOnce();
    expect(prisma.user.update).toHaveBeenCalledOnce();
  });

  it('nén folder thành ZIP và giữ đường dẫn tương đối', async () => {
    const temporaryDirectory = join(uploadRoot, '.tmp', 'folder');
    const firstPath = join(temporaryDirectory, 'first-id');
    const secondPath = join(temporaryDirectory, 'second-id');

    await mkdir(temporaryDirectory, { recursive: true });
    await writeFile(firstPath, 'first file');
    await writeFile(secondPath, 'second file');

    const result = await service.create(
      userId,
      {
        upload_type: 'folder',
        relative_paths: JSON.stringify([
          'documents/a.txt',
          'documents/images/logo.txt',
        ]),
      },
      [
        createUploadedFile({
          path: firstPath,
          destination: temporaryDirectory,
          originalName: 'a.txt',
          mimeType: 'text/plain',
          size: 10,
        }),
        createUploadedFile({
          path: secondPath,
          destination: temporaryDirectory,
          originalName: 'logo.txt',
          mimeType: 'text/plain',
          size: 11,
        }),
      ],
    );

    const zipPath = join(uploadRoot, ...result.storage_key.split('/'));
    const zip = await readFile(zipPath);

    expect(result.original_name).toBe('documents.zip');
    expect(result.mime_type).toBe('application/zip');
    expect(zip.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect(zip.includes(Buffer.from('documents/a.txt'))).toBe(true);
    expect(zip.includes(Buffer.from('documents/images/logo.txt'))).toBe(true);
    await expect(access(temporaryDirectory)).rejects.toThrow();
  });

  it('từ chối đường dẫn vượt ra ngoài folder và vẫn xóa file tạm', async () => {
    const temporaryDirectory = join(uploadRoot, '.tmp', 'invalid-path');
    const temporaryPath = join(temporaryDirectory, 'temporary-id');

    await mkdir(temporaryDirectory, { recursive: true });
    await writeFile(temporaryPath, 'secret');

    await expect(
      service.create(
        userId,
        {
          upload_type: 'folder',
          relative_paths: JSON.stringify(['../secret.txt']),
        },
        [
          createUploadedFile({
            path: temporaryPath,
            destination: temporaryDirectory,
            originalName: 'secret.txt',
            mimeType: 'text/plain',
            size: 6,
          }),
        ],
      ),
    ).rejects.toThrow('Đường dẫn file trong folder không hợp lệ');

    await expect(access(temporaryDirectory)).rejects.toThrow();
    expect(prisma.file.create).not.toHaveBeenCalled();
  });
});

function createUploadedFile(input: {
  path: string;
  destination: string;
  originalName: string;
  mimeType: string;
  size: number;
}): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: input.originalName,
    encoding: '7bit',
    mimetype: input.mimeType,
    size: input.size,
    destination: input.destination,
    filename: basename(input.path),
    path: input.path,
    buffer: Buffer.alloc(0),
  };
}
