import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildDownloadUrl,
  buildEncodedSharePath,
  buildShareUrl,
  encodePathSegments,
  resolveApiBaseUrl,
  resolveFrontendBaseUrl,
} from './share-url.util.js';

describe('share-url.util', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.FRONTEND_URL;
    delete process.env.APP_URL;
    delete process.env.API_URL;
    delete process.env.CORS_ORIGINS;
    delete process.env.NODE_ENV;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('URL-encode các ký tự đặc biệt và tiếng Việt mà không double-encode', () => {
    expect(encodePathSegments('/1/files/báo cáo 2026/')).toBe(
      '1/files/b%C3%A1o%20c%C3%A1o%202026',
    );
    expect(encodePathSegments('1/files/b%C3%A1o%20c%C3%A1o')).toBe(
      '1/files/b%C3%A1o%20c%C3%A1o',
    );
    expect(buildEncodedSharePath('1/files/tai lieu')).toBe('/1/files/tai%20lieu');
  });

  it('buildShareUrl sinh link trang chia sẻ đã URL-encode hoàn chỉnh', () => {
    const url = buildShareUrl('https://xfile.julylun.io.vn/', 42, '1/files/bao cao');
    expect(url).toBe('https://xfile.julylun.io.vn/g/42?path=%2F1%2Ffiles%2Fbao%20cao');
  });

  it('buildDownloadUrl sinh link tải trực tiếp đã URL-encode', () => {
    const url = buildDownloadUrl('https://xfile.julylun.io.vn/api/backend', '1/files/tai lieu');
    expect(url).toBe('https://xfile.julylun.io.vn/api/backend/1/files/tai%20lieu/download');
  });

  it('resolveFrontendBaseUrl ưu tiên tên miền production từ CORS_ORIGINS thay vì localhost trong production', () => {
    process.env.NODE_ENV = 'production';
    process.env.CORS_ORIGINS = 'https://xFile.julylun.io.vn,https://xfile.julylun.io.vn';

    const req = {
      protocol: 'http',
      headers: {
        host: 'backend:3000',
        origin: 'http://localhost:3000',
      },
    };

    expect(resolveFrontendBaseUrl(req)).toBe('https://xfile.julylun.io.vn');
  });

  it('resolveFrontendBaseUrl tự động đổi theo tên miền khi đi qua reverse proxy với x-forwarded-host', () => {
    process.env.NODE_ENV = 'production';
    process.env.CORS_ORIGINS = 'https://xfile.julylun.io.vn';

    const req = {
      protocol: 'http',
      headers: {
        host: 'backend:3000',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'files.new-domain.com',
        'x-frontend-origin': 'https://files.new-domain.com',
      },
    };

    expect(resolveFrontendBaseUrl(req)).toBe('https://files.new-domain.com');
    expect(resolveApiBaseUrl(req, 'https://files.new-domain.com')).toBe(
      'https://files.new-domain.com/api/backend',
    );
  });

  it('resolveFrontendBaseUrl ưu tiên FRONTEND_URL hoặc APP_URL nếu được cấu hình', () => {
    process.env.FRONTEND_URL = 'https://custom.example.com/';
    expect(resolveFrontendBaseUrl()).toBe('https://custom.example.com');
  });
});
