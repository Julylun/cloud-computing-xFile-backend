export type RequestLike = {
  protocol?: string;
  headers?: Record<string, string | string[] | undefined>;
  get?: (name: string) => string | undefined;
};

const DEFAULT_PRODUCTION_FRONTEND_URL = 'https://xfile.julylun.io.vn';

function firstHeaderValue(req: RequestLike | undefined, name: string): string | undefined {
  if (!req) return undefined;
  const fromGet = typeof req.get === 'function' ? req.get(name) : undefined;
  const raw = fromGet ?? req.headers?.[name.toLowerCase()] ?? req.headers?.[name];
  if (Array.isArray(raw)) {
    return raw[0]?.split(',')[0]?.trim() || undefined;
  }
  if (typeof raw === 'string') {
    return raw.split(',')[0]?.trim() || undefined;
  }
  return undefined;
}

export function parseOrigin(raw?: string): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}`.replace(/\/$/, '');
  } catch {
    return null;
  }
}

function getHostname(origin: string): string {
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function isInternalDockerHost(hostname: string): boolean {
  if (!hostname) return true;
  const lower = hostname.toLowerCase();
  if (lower === 'backend' || lower === 'xfile-backend' || lower === 'frontend' || lower === 'xfile-frontend') {
    return true;
  }
  return !lower.includes('.') && lower !== 'localhost';
}

function isLocalhostHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]'
  );
}

function getConfiguredCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS ?? '';
  return raw
    .split(',')
    .map((item) => parseOrigin(item))
    .filter((item): item is string => Boolean(item));
}

function stripPort(host?: string): string {
  if (!host) return '';
  return host.replace(/:\d+$/, '').toLowerCase();
}

function isTrustedOrigin(origin: string, forwardedHost?: string): boolean {
  const hostname = getHostname(origin);
  if (!hostname || isInternalDockerHost(hostname)) {
    return false;
  }

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd && isLocalhostHost(hostname)) {
    return false;
  }

  if (!isProd) {
    return true;
  }

  const configuredHosts = new Set(
    [
      process.env.FRONTEND_URL,
      process.env.APP_URL,
      ...getConfiguredCorsOrigins(),
    ]
      .map((item) => parseOrigin(item))
      .filter((item): item is string => Boolean(item))
      .map((item) => getHostname(item)),
  );

  if (configuredHosts.has(hostname)) {
    return true;
  }

  const normalizedForwardedHost = stripPort(forwardedHost);
  if (
    normalizedForwardedHost &&
    !isInternalDockerHost(normalizedForwardedHost) &&
    !isLocalhostHost(normalizedForwardedHost) &&
    hostname === normalizedForwardedHost
  ) {
    return true;
  }

  return false;
}

/**
 * URL-encode từng segment của đường dẫn mà không encode ký tự '/' phân tách
 * và không double-encode các segment đã được encode sẵn.
 */
export function encodePathSegments(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return encodeURIComponent(decodeURIComponent(segment));
      } catch {
        return encodeURIComponent(segment);
      }
    })
    .join('/');
}

/**
 * Xác định domain frontend hiện tại để sinh link chia sẻ theo tên miền production.
 * Không hardcode localhost trong môi trường production và tự thích ứng khi đổi domain.
 */
export function resolveFrontendBaseUrl(req?: RequestLike): string {
  const explicit = parseOrigin(process.env.FRONTEND_URL || process.env.APP_URL);
  if (explicit) {
    return explicit;
  }

  const forwardedProto = firstHeaderValue(req, 'x-forwarded-proto') || req?.protocol || 'https';
  const forwardedHost = firstHeaderValue(req, 'x-forwarded-host');

  const requestCandidates: Array<string | null> = [
    parseOrigin(firstHeaderValue(req, 'x-frontend-origin')),
    parseOrigin(firstHeaderValue(req, 'origin')),
    parseOrigin(firstHeaderValue(req, 'referer')),
    forwardedHost && !stripPort(forwardedHost).startsWith('api-')
      ? parseOrigin(`${forwardedProto}://${forwardedHost}`)
      : null,
  ];

  for (const candidate of requestCandidates) {
    if (candidate && isTrustedOrigin(candidate, forwardedHost)) {
      return candidate;
    }
  }

  const corsOrigins = getConfiguredCorsOrigins();
  const productionCorsOrigin = corsOrigins.find(
    (origin) => !isLocalhostHost(getHostname(origin)) && !isInternalDockerHost(getHostname(origin)),
  );
  if (productionCorsOrigin) {
    return productionCorsOrigin;
  }

  if (process.env.NODE_ENV !== 'production') {
    const reqHost = firstHeaderValue(req, 'host');
    if (reqHost && !isInternalDockerHost(stripPort(reqHost))) {
      const candidate = parseOrigin(`${req?.protocol || 'http'}://${reqHost}`);
      if (candidate) {
        return candidate;
      }
    }
    if (corsOrigins[0]) {
      return corsOrigins[0];
    }
  }

  return DEFAULT_PRODUCTION_FRONTEND_URL;
}

/**
 * Xác định base URL cho endpoint tải file trực tiếp từ backend.
 */
export function resolveApiBaseUrl(req?: RequestLike, frontendBaseUrl?: string): string {
  const explicit = parseOrigin(process.env.API_URL);
  if (explicit) {
    return explicit;
  }

  const resolvedFrontend = frontendBaseUrl ?? resolveFrontendBaseUrl(req);
  const frontendHost = getHostname(resolvedFrontend);

  const forwardedProto = firstHeaderValue(req, 'x-forwarded-proto') || req?.protocol || 'https';
  const forwardedHost = firstHeaderValue(req, 'x-forwarded-host');
  const directHost = forwardedHost || firstHeaderValue(req, 'host');
  const directHostName = stripPort(directHost);

  if (
    directHost &&
    !isInternalDockerHost(directHostName) &&
    (process.env.NODE_ENV !== 'production' || !isLocalhostHost(directHostName)) &&
    directHostName !== frontendHost
  ) {
    const directOrigin = parseOrigin(`${forwardedProto}://${directHost}`);
    if (directOrigin) {
      return directOrigin;
    }
  }

  return `${resolvedFrontend.replace(/\/$/, '')}/api/backend`;
}

/**
 * Chuẩn hóa share_path theo chuẩn URL-encoded: /<userId>/files/<encodedSlug>
 */
export function buildEncodedSharePath(slug: string): string {
  return `/${encodePathSegments(slug)}`;
}

/**
 * Sinh URL trang chia sẻ trên Frontend đã được URL-encode đầy đủ.
 * Ví dụ: https://xfile.julylun.io.vn/g/10?path=%2F1%2Ffiles%2Fbao-cao
 */
export function buildShareUrl(
  frontendBaseUrl: string,
  linkId: number | string,
  slug: string,
): string {
  const cleanBase = frontendBaseUrl.replace(/\/$/, '');
  const cleanSlug = slug.trim().replace(/^\/+|\/+$/g, '');
  let decodedSlug = cleanSlug;
  try {
    decodedSlug = cleanSlug
      .split('/')
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment))
      .join('/');
  } catch {
    decodedSlug = cleanSlug;
  }

  const sharePath = `/${decodedSlug}`;
  return `${cleanBase}/g/${encodeURIComponent(String(linkId))}?path=${encodeURIComponent(sharePath)}`;
}

/**
 * Sinh URL tải file trực tiếp đã được URL-encode đầy đủ.
 */
export function buildDownloadUrl(apiBaseUrl: string, slug: string): string {
  const cleanBase = apiBaseUrl.replace(/\/$/, '');
  return `${cleanBase}/${encodePathSegments(slug)}/download`;
}
