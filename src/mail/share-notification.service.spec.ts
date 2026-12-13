import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkAccessMode } from '../generated/prisma/enums.js';
import { ShareNotificationService } from './share-notification.service.js';

describe('ShareNotificationService', () => {
  let mailerMock: { sendMail: ReturnType<typeof vi.fn> };
  let service: ShareNotificationService;

  beforeEach(() => {
    mailerMock = {
      sendMail: vi.fn().mockResolvedValue({}),
    };
    service = new ShareNotificationService(mailerMock as never);
  });

  it('gửi email thông báo cho danh sách người nhận (loại bỏ trùng lặp) kèm link đã URL-encode', async () => {
    await service.sendFileSharedNotification({
      recipientEmails: ['UserA@Example.com', 'usera@example.com', 'userb@example.com'],
      sharerName: 'Nguyen Van A',
      sharerEmail: 'owner@example.com',
      fileName: 'Bao cao.pdf',
      fileSizeBytes: 2048n,
      shareUrl: 'https://xfile.julylun.io.vn/g/10?path=%2F1%2Ffiles%2Fbao%20cao',
      teamNames: ['Nhóm Đồ Án'],
      accessMode: LinkAccessMode.private,
      maxAccessCount: 5,
    });

    expect(mailerMock.sendMail).toHaveBeenCalledTimes(2);
    const firstCall = mailerMock.sendMail.mock.calls[0][0];
    expect(firstCall.to).toBe('usera@example.com');
    expect(firstCall.subject).toContain('Nhóm Đồ Án');
    expect(firstCall.text).toContain(
      'https://xfile.julylun.io.vn/g/10?path=%2F1%2Ffiles%2Fbao%20cao',
    );
    expect(firstCall.html).toContain(
      'https://xfile.julylun.io.vn/g/10?path=%2F1%2Ffiles%2Fbao%20cao',
    );
  });

  it('không ném lỗi khi gửi mail thất bại cho một người nhận', async () => {
    mailerMock.sendMail
      .mockRejectedValueOnce(new Error('SMTP timeout'))
      .mockResolvedValueOnce({});

    await expect(
      service.sendFileSharedNotification({
        recipientEmails: ['fail@example.com', 'ok@example.com'],
        sharerName: 'Owner',
        fileName: 'test.txt',
        shareUrl: 'https://xfile.julylun.io.vn/g/1?path=%2F1%2Ffiles%2Ftest',
      }),
    ).resolves.toBeUndefined();

    expect(mailerMock.sendMail).toHaveBeenCalledTimes(2);
  });
});
