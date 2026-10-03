// Seed dữ liệu mẫu cho demo Sheets — chạy: npm run prisma:seed
// Dữ liệu này sẽ hiện trong Neon SQL Editor để kiểm tra.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  ExpiryMode,
  LinkAccessMode,
  LinkStatus,
  PrismaClient,
  TeamRole,
  UserPlan,
} from '../src/generated/prisma/client.js';

const adapter = new PrismaPg({ connectionString: process.env['DATABASE_URL']! });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('🌱 Bắt đầu seed...');

  // Xoá sạch theo thứ tự ngược phụ thuộc (không dựa vào cascade)
  await prisma.linkEmailAllowlist.deleteMany();
  await prisma.linkFile.deleteMany();
  await prisma.link.deleteMany();
  await prisma.file.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.team.deleteMany();
  await prisma.authToken.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.user.deleteMany();

  // ── Users ────────────────────────────────────────────────
  const alice = await prisma.user.create({
    data: {
      email: 'alice@demo.com',
      username: 'alice',
      password_hash: '$demo$not-a-real-hash',
      display_name: 'Alice Nguyễn',
      plan: UserPlan.premium,
      storage_used_bytes: BigInt(15 * 1024 * 1024),
    },
  });
  const bob = await prisma.user.create({
    data: {
      email: 'bob@demo.com',
      username: 'bob',
      password_hash: '$demo$not-a-real-hash',
      display_name: 'Bob Trần',
      plan: UserPlan.free,
      storage_used_bytes: BigInt(3 * 1024 * 1024),
    },
  });
  const carol = await prisma.user.create({
    data: {
      email: 'carol@demo.com',
      username: 'carol',
      password_hash: '$demo$not-a-real-hash',
      display_name: 'Carol Lê',
      plan: UserPlan.free,
      storage_used_bytes: BigInt(0),
    },
  });

  // ── Teams (D1, D3, D6) ───────────────────────────────────
  const teamDesign = await prisma.team.create({
    data: { name: 'Design Team', owner_id: alice.id },
  });
  const teamOps = await prisma.team.create({
    data: { name: 'Ops Team', owner_id: bob.id },
  });

  await prisma.teamMember.createMany({
    data: [
      { team_id: teamDesign.id, user_id: alice.id, role: TeamRole.owner },
      { team_id: teamDesign.id, user_id: bob.id, role: TeamRole.admin },
      { team_id: teamDesign.id, user_id: carol.id, role: TeamRole.member },
      { team_id: teamOps.id, user_id: bob.id, role: TeamRole.owner },
      { team_id: teamOps.id, user_id: carol.id, role: TeamRole.member },
    ],
  });

  // ── Files (B1, B2) ───────────────────────────────────────
  const f1 = await prisma.file.create({
    data: {
      owner_id: alice.id,
      original_name: 'bao-cao-thang-10.pdf',
      size_bytes: BigInt(2_400_000),
      mime_type: 'application/pdf',
      storage_key: 'demo/2026/10/bao-cao-thang-10.pdf',
    },
  });
  const f2 = await prisma.file.create({
    data: {
      owner_id: alice.id,
      team_id: teamDesign.id,
      original_name: 'mockup-v2.png',
      size_bytes: BigInt(5_100_000),
      mime_type: 'image/png',
      storage_key: 'demo/2026/10/mockup-v2.png',
    },
  });
  const f3 = await prisma.file.create({
    data: {
      owner_id: bob.id,
      original_name: 'so-do-luong-duong.zip',
      size_bytes: BigInt(8_800_000),
      mime_type: 'application/zip',
      storage_key: 'demo/2026/10/so-do-luong-duong.zip',
    },
  });
  // File của Guest — owner_id = null (B2)
  const f4 = await prisma.file.create({
    data: {
      owner_id: null,
      original_name: 'guest-upload.txt',
      size_bytes: BigInt(1_200),
      mime_type: 'text/plain',
      storage_key: 'demo/guest/guest-upload.txt',
    },
  });

  // ── Links (B1, B2, C1–C5, D4) ───────────────────────────
  // B1 — public, không hết hạn
  const l1 = await prisma.link.create({
    data: {
      owner_id: alice.id,
      slug: 'bao-cao-thang-10',
      title: 'Báo cáo tháng 10',
      access_mode: LinkAccessMode.public,
      status: LinkStatus.active,
      expiry_mode: ExpiryMode.none,
      access_count: 42,
      download_count: 17,
    },
  });

  // B1 — private
  const l2 = await prisma.link.create({
    data: {
      owner_id: alice.id,
      slug: 'ke-hoach-q4',
      title: 'Kế hoạch Q4 (nội bộ)',
      access_mode: LinkAccessMode.private,
      status: LinkStatus.active,
      expiry_mode: ExpiryMode.none,
    },
  });

  // C1 — có mật khẩu
  const l3 = await prisma.link.create({
    data: {
      owner_id: alice.id,
      slug: 'hop-dong-2026',
      title: 'Hợp đồng 2026',
      access_mode: LinkAccessMode.password,
      password_hash: '$demo$not-a-real-hash',
      status: LinkStatus.active,
      expiry_mode: ExpiryMode.none,
    },
  });

  // C5 — hết hạn theo thời gian (đã hết hạn rồi)
  const l4 = await prisma.link.create({
    data: {
      owner_id: bob.id,
      slug: 'flash-sale-2026',
      title: 'Flash sale (đã hết hạn)',
      access_mode: LinkAccessMode.public,
      status: LinkStatus.active,
      expiry_mode: ExpiryMode.time,
      expires_at: new Date('2026-09-30T00:00:00Z'),
      access_count: 300,
      download_count: 120,
    },
  });

  // C5 — hết hạn theo số lượt (đã chạm giới hạn)
  const l5 = await prisma.link.create({
    data: {
      owner_id: bob.id,
      slug: 'limited-download',
      title: 'Tải tối đa 5 lượt',
      access_mode: LinkAccessMode.public,
      status: LinkStatus.active,
      expiry_mode: ExpiryMode.access_count,
      max_access_count: 5,
      access_count: 5,
      download_count: 5,
    },
  });

  // C1 + C4 — chế độ mail, đang tạm vô hiệu hoá
  const l6 = await prisma.link.create({
    data: {
      owner_id: alice.id,
      slug: 'tuyen-dung-2026',
      title: 'Tuyển dụng 2026',
      access_mode: LinkAccessMode.mail,
      status: LinkStatus.disabled,
      expiry_mode: ExpiryMode.none,
    },
  });
  await prisma.linkEmailAllowlist.createMany({
    data: [
      { link_id: l6.id, email: 'ungvien1@gmail.com' },
      { link_id: l6.id, email: 'ungvien2@gmail.com' },
      { link_id: l6.id, email: 'hr@congty.com' },
    ],
  });

  // D4 — link thuộc team
  const l7 = await prisma.link.create({
    data: {
      team_id: teamDesign.id,
      owner_id: alice.id,
      slug: 'design-shared',
      title: 'Tài liệu design dùng chung',
      access_mode: LinkAccessMode.team,
      status: LinkStatus.active,
      expiry_mode: ExpiryMode.none,
    },
  });

  // B2 — link của Guest (owner_id = null, hết hạn 1 ngày)
  const l8 = await prisma.link.create({
    data: {
      owner_id: null,
      slug: 'guest-link-1',
      title: 'Link tải file của khách',
      access_mode: LinkAccessMode.public,
      status: LinkStatus.active,
      expiry_mode: ExpiryMode.time,
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
      access_count: 1,
      download_count: 1,
    },
  });

  // ── Link ↔ File ──────────────────────────────────────────
  await prisma.linkFile.createMany({
    data: [
      { link_id: l1.id, file_id: f1.id },
      { link_id: l1.id, file_id: f2.id },
      { link_id: l3.id, file_id: f1.id },
      { link_id: l5.id, file_id: f3.id },
      { link_id: l7.id, file_id: f2.id },
      { link_id: l7.id, file_id: f1.id },
      { link_id: l8.id, file_id: f4.id },
    ],
  });

  // ── Password reset token (A2) ────────────────────────────
  await prisma.passwordResetToken.create({
    data: {
      user_id: carol.id,
      token_hash: '$demo$reset-hash-carol',
      expires_at: new Date(Date.now() + 30 * 60 * 1000),
    },
  });

  // ── Tổng kết ─────────────────────────────────────────────
  const counts = {
    users: await prisma.user.count(),
    teams: await prisma.team.count(),
    team_members: await prisma.teamMember.count(),
    files: await prisma.file.count(),
    links: await prisma.link.count(),
    link_files: await prisma.linkFile.count(),
    link_email_allowlist: await prisma.linkEmailAllowlist.count(),
    password_reset_tokens: await prisma.passwordResetToken.count(),
  };
  console.log('✅ Seed xong. Số dòng trong mỗi bảng:');
  for (const [table, n] of Object.entries(counts)) {
    console.log(`   ${table.padEnd(22)} ${n}`);
  }
}

main()
  .catch((e) => {
    console.error('❌ Seed lỗi:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());