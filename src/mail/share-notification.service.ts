import { Injectable, Logger } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';
import { LinkAccessMode } from '../generated/prisma/enums.js';

export interface ShareNotificationParams {
  recipientEmails: string[];
  sharerName: string;
  sharerEmail?: string;
  fileName: string;
  fileSizeBytes?: bigint | number | string;
  shareUrl: string;
  teamNames?: string[];
  accessMode?: LinkAccessMode;
  expiresAt?: Date | null;
  maxAccessCount?: number | null;
}

@Injectable()
export class ShareNotificationService {
  private readonly logger = new Logger(ShareNotificationService.name);

  constructor(private readonly mailer: MailerService) {}

  async sendFileSharedNotification(params: ShareNotificationParams): Promise<void> {
    const uniqueRecipients = [
      ...new Set(
        params.recipientEmails
          .map((email) => email?.trim().toLowerCase())
          .filter((email): email is string => Boolean(email)),
      ),
    ];

    if (uniqueRecipients.length === 0) {
      return;
    }

    const sharerDisplay = params.sharerName?.trim() || params.sharerEmail || 'Một người dùng xFile';
    const fileName = params.fileName || 'Tệp chia sẻ';
    const teamNames = (params.teamNames ?? []).map((name) => name.trim()).filter(Boolean);
    const encodedShareUrl = this.ensureUrlEncoded(params.shareUrl);
    const formattedSize = this.formatFileSize(params.fileSizeBytes);
    const expiryInfo = this.formatExpiryInfo(params.expiresAt, params.maxAccessCount);
    const accessNote = this.formatAccessNote(params.accessMode, teamNames.length > 0);

    const subject =
      teamNames.length > 0
        ? `[xFile] ${sharerDisplay} đã chia sẻ tệp "${fileName}" vào nhóm ${teamNames.join(', ')}`
        : `[xFile] ${sharerDisplay} đã chia sẻ tệp "${fileName}" với bạn`;

    const textLines = [
      `${sharerDisplay}${params.sharerEmail ? ` (${params.sharerEmail})` : ''} đã chia sẻ một tệp với bạn trên xFile.`,
      '',
      `Tên tệp: ${fileName}`,
      ...(formattedSize ? [`Dung lượng: ${formattedSize}`] : []),
      ...(teamNames.length > 0 ? [`Nhóm được chia sẻ: ${teamNames.join(', ')}`] : []),
      ...(expiryInfo ? [`Giới hạn: ${expiryInfo}`] : []),
      ...(accessNote ? [`Lưu ý: ${accessNote}`] : []),
      '',
      `Link tải tệp: ${encodedShareUrl}`,
    ];

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #111827;">
        <h2 style="margin: 0 0 12px; color: #1d4ed8;">Bạn có một tệp mới được chia sẻ trên xFile</h2>
        <p style="margin: 0 0 16px; line-height: 1.6;">
          <strong>${this.escapeHtml(sharerDisplay)}</strong>${
            params.sharerEmail ? ` (${this.escapeHtml(params.sharerEmail)})` : ''
          } đã chia sẻ tệp với bạn${
            teamNames.length > 0
              ? ` trong nhóm <strong>${this.escapeHtml(teamNames.join(', '))}</strong>`
              : ''
          }.
        </p>

        <div style="background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px; margin-bottom: 20px;">
          <p style="margin: 0 0 6px;"><strong>Tệp:</strong> ${this.escapeHtml(fileName)}</p>
          ${formattedSize ? `<p style="margin: 0 0 6px;"><strong>Dung lượng:</strong> ${this.escapeHtml(formattedSize)}</p>` : ''}
          ${teamNames.length > 0 ? `<p style="margin: 0 0 6px;"><strong>Nhóm:</strong> ${this.escapeHtml(teamNames.join(', '))}</p>` : ''}
          ${expiryInfo ? `<p style="margin: 0 0 6px;"><strong>Giới hạn:</strong> ${this.escapeHtml(expiryInfo)}</p>` : ''}
          ${accessNote ? `<p style="margin: 0; color: #4b5563;">${this.escapeHtml(accessNote)}</p>` : ''}
        </div>

        <p style="margin: 0 0 20px;">
          <a href="${this.escapeHtml(encodedShareUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 8px;">
            Mở &amp; Tải tệp ngay
          </a>
        </p>

        <p style="margin: 0 0 8px; font-size: 13px; color: #4b5563;">
          Hoặc sao chép đường dẫn sau vào trình duyệt:
        </p>
        <p style="margin: 0; font-size: 13px; word-break: break-all;">
          <a href="${this.escapeHtml(encodedShareUrl)}" style="color: #2563eb;">${this.escapeHtml(encodedShareUrl)}</a>
        </p>
      </div>
    `;

    const results = await Promise.allSettled(
      uniqueRecipients.map((recipient) =>
        this.mailer.sendMail({
          to: recipient,
          subject,
          text: textLines.join('\n'),
          html,
        }),
      ),
    );

    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        const message =
          result.reason instanceof Error ? result.reason.message : String(result.reason);
        this.logger.warn(
          `[Mailer Warning] Không thể gửi thông báo chia sẻ tệp tới ${uniqueRecipients[index]}: ${message}`,
        );
      }
    });
  }

  private ensureUrlEncoded(rawUrl: string): string {
    try {
      return new URL(rawUrl).toString();
    } catch {
      return encodeURI(rawUrl);
    }
  }

  private formatFileSize(sizeBytes?: bigint | number | string): string {
    if (sizeBytes === undefined || sizeBytes === null) return '';
    const bytes = Number(sizeBytes);
    if (!Number.isFinite(bytes) || bytes < 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private formatExpiryInfo(expiresAt?: Date | null, maxAccessCount?: number | null): string {
    const parts: string[] = [];
    if (expiresAt) {
      const date = new Date(expiresAt);
      if (!Number.isNaN(date.getTime())) {
        const formatted = new Intl.DateTimeFormat('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(date);
        parts.push(`Hết hạn lúc ${formatted} (GMT+7)`);
      }
    }
    if (maxAccessCount && maxAccessCount > 0) {
      parts.push(`Tối đa ${maxAccessCount} lượt tải`);
    }
    return parts.join(' · ');
  }

  private formatAccessNote(accessMode?: LinkAccessMode, isTeamShare = false): string {
    const notes: string[] = [];
    if (accessMode === LinkAccessMode.password) {
      notes.push('Tệp này được bảo vệ bằng mật khẩu.');
    }
    if (accessMode === LinkAccessMode.private || isTeamShare) {
      notes.push('Vui lòng đăng nhập bằng tài khoản được cấp quyền để tải tệp.');
    }
    return notes.join(' ');
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
