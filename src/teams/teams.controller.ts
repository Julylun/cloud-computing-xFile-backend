import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import * as fs from 'node:fs';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { AddMemberDto } from './dto/add-member.dto.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import { DownloadByQrDto } from './dto/download-by-qr.dto.js';
import { SearchTeamsDto } from './dto/search-teams.dto.js';
import { ShareLinkTeamDto } from './dto/share-link-team.dto.js';
import { TeamLinkResponseDto } from './dto/team-link-response.dto.js';
import { TeamQrResponseDto } from './dto/team-qr-response.dto.js';
import { TeamResponseDto } from './dto/team-response.dto.js';
import { TransferOwnershipDto } from './dto/transfer-ownership.dto.js';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto.js';
import { UpdateTeamDto } from './dto/update-team.dto.js';
import { TeamsService } from './teams.service.js';

@ApiTags('Teams')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'D1 — Tạo team mới',
    description:
      'Tạo team mới. Người tạo tự động trở thành owner và là thành viên đầu tiên của team.',
  })
  @ApiResponse({ status: 201, description: 'Tạo team thành công', type: TeamResponseDto })
  @ApiResponse({ status: 400, description: 'Tên team không hợp lệ' })
  createTeam(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateTeamDto,
  ): Promise<TeamResponseDto> {
    return this.teamsService.createTeam(req.user.id, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Danh sách team của tôi',
    description:
      'Lấy tất cả team mà người dùng hiện tại đang là thành viên (kể cả team tự tạo). Có 2 bộ lọc độc lập: team_name và username; team thỏa mãn một trong hai điều kiện sẽ được trả về.',
  })
  @ApiResponse({
    status: 200,
    description: 'Lấy danh sách team thành công',
    type: [TeamResponseDto],
  })
  getMyTeams(
    @Req() req: AuthenticatedRequest,
    @Query() query: SearchTeamsDto,
  ): Promise<TeamResponseDto[]> {
    return this.teamsService.getMyTeams(req.user.id, query);
  }

  @Post('download-by-qr')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'D5 — Quét QR / Nhập mã QR để tải file về máy (Dành cho thành viên team đã đăng nhập)',
    description:
      'Thành viên trong team sau khi đăng nhập, dán chuỗi URL hoặc nội dung quét được từ mã QR vào đây để tải trực tiếp file về máy tính. Hỗ trợ nhập mật khẩu nếu link có bảo vệ mật khẩu.',
  })
  @ApiResponse({
    status: 200,
    description: 'Tải file thành công (stream tải file về máy tính)',
    content: {
      'application/octet-stream': {
        schema: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Nội dung mã QR không hợp lệ' })
  @ApiResponse({ status: 401, description: 'Mật khẩu không đúng hoặc chưa đăng nhập' })
  @ApiResponse({ status: 403, description: 'Không thuộc nhóm được cấp quyền tải file này hoặc link đã hết hạn' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy file' })
  async downloadByQr(
    @Req() req: AuthenticatedRequest,
    @Body() dto: DownloadByQrDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const downloadData = await this.teamsService.downloadByQr(req.user, dto);

    res.set({
      'Content-Type': downloadData.mimeType || 'application/octet-stream',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(downloadData.originalName)}`,
      'Content-Length': downloadData.sizeBytes.toString(),
      'X-Content-Type-Options': 'nosniff',
    });

    const fileStream = fs.createReadStream(downloadData.filePath);
    return new StreamableFile(fileStream);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Xem chi tiết team (chỉ owner/admin)',
    description:
      'Xem thông tin chi tiết 1 team kèm danh sách thành viên. Chỉ chủ sở hữu (owner) hoặc quản trị viên (admin) của team mới có quyền xem.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiResponse({ status: 200, description: 'Lấy chi tiết team thành công', type: TeamResponseDto })
  @ApiResponse({ status: 403, description: 'Chỉ chủ sở hữu hoặc quản trị viên team mới có quyền xem chi tiết' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team' })
  getTeamDetail(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TeamResponseDto> {
    return this.teamsService.getTeamDetail(req.user.id, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'D2 — Đổi tên team',
    description: 'Đổi tên team. Chỉ chủ sở hữu (owner) của team mới có quyền thực hiện.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiResponse({ status: 200, description: 'Đổi tên team thành công', type: TeamResponseDto })
  @ApiResponse({ status: 403, description: 'Chỉ chủ sở hữu team mới có quyền đổi tên' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team' })
  renameTeam(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTeamDto,
  ): Promise<TeamResponseDto> {
    return this.teamsService.renameTeam(req.user.id, id, dto);
  }

  @Post(':id/members')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'D3 & D6 — Thêm thành viên vào team',
    description:
      'Thêm 1 người dùng (theo email) vào team kèm vai trò (admin/member). Chủ sở hữu hoặc Quản trị viên có quyền thêm thành viên.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiResponse({ status: 201, description: 'Thêm thành viên thành công', type: TeamResponseDto })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ' })
  @ApiResponse({ status: 403, description: 'Không có quyền thêm thành viên' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team hoặc người dùng với email này' })
  @ApiResponse({ status: 409, description: 'Người dùng đã là thành viên của team' })
  addMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AddMemberDto,
  ): Promise<TeamResponseDto> {
    return this.teamsService.addMember(req.user.id, id, dto);
  }

  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'D3 & D6 — Xóa thành viên khỏi team',
    description:
      'Xóa 1 thành viên khỏi team. Chủ sở hữu có thể xóa bất kỳ ai trừ chính mình. Quản trị viên có thể xóa thành viên thường. Thành viên thường có thể tự rời team.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiParam({ name: 'userId', type: Number, description: 'ID của thành viên cần xóa' })
  @ApiResponse({ status: 200, description: 'Xóa thành viên thành công', type: TeamResponseDto })
  @ApiResponse({ status: 400, description: 'Không thể xóa chủ sở hữu khỏi team' })
  @ApiResponse({ status: 403, description: 'Không có quyền xóa thành viên này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team hoặc thành viên' })
  removeMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
  ): Promise<TeamResponseDto> {
    return this.teamsService.removeMember(req.user.id, id, userId);
  }

  @Patch(':id/members/:userId/role')
  @ApiOperation({
    summary: 'D6 — Phân quyền thành viên (Team role)',
    description:
      'Cập nhật vai trò của thành viên trong team (admin hoặc member). Chỉ chủ sở hữu (owner) của team mới có quyền thực hiện.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiParam({ name: 'userId', type: Number, description: 'ID của thành viên cần cập nhật vai trò' })
  @ApiResponse({ status: 200, description: 'Cập nhật vai trò thành công', type: TeamResponseDto })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ' })
  @ApiResponse({ status: 403, description: 'Chỉ chủ sở hữu team mới có quyền đổi vai trò' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy thành viên trong team' })
  updateMemberRole(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: UpdateMemberRoleDto,
  ): Promise<TeamResponseDto> {
    return this.teamsService.updateMemberRole(req.user.id, id, userId, dto);
  }

  @Post(':id/transfer-ownership')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'D6 — Chuyển quyền chủ sở hữu team (Transfer Ownership)',
    description:
      'Chuyển quyền chủ sở hữu team cho 1 thành viên khác trong team. Owner cũ sẽ trở thành admin. Chỉ owner hiện tại mới có quyền thực hiện.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiResponse({ status: 200, description: 'Chuyển quyền chủ sở hữu thành công', type: TeamResponseDto })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ' })
  @ApiResponse({ status: 403, description: 'Chỉ chủ sở hữu team mới có quyền chuyển giao' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team' })
  transferOwnership(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TransferOwnershipDto,
  ): Promise<TeamResponseDto> {
    return this.teamsService.transferOwnership(req.user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Xóa team',
    description:
      'Xóa mềm team. Chỉ chủ sở hữu (owner) mới có quyền thực hiện. Team đã xóa sẽ không còn hiển thị trong danh sách.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team cần xóa' })
  @ApiResponse({ status: 200, description: 'Xóa team thành công' })
  @ApiResponse({ status: 403, description: 'Chỉ chủ sở hữu team mới có quyền xóa' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team' })
  deleteTeam(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ message: string }> {
    return this.teamsService.deleteTeam(req.user.id, id);
  }

  @Get(':id/links')
  @ApiOperation({
    summary: 'D4 — Danh sách links được chia sẻ trong team',
    description:
      'Lấy toàn bộ các link chia sẻ file đã được thêm vào team. Tất cả thành viên trong team đều có quyền xem.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiResponse({
    status: 200,
    description: 'Lấy danh sách link của team thành công',
    type: [TeamLinkResponseDto],
  })
  @ApiResponse({ status: 403, description: 'Bạn không phải là thành viên của team này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team' })
  getTeamLinks(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TeamLinkResponseDto[]> {
    const baseUrl = this.getBaseUrl(req);
    return this.teamsService.getTeamLinks(req.user.id, id, baseUrl);
  }

  @Post(':id/links')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'D4 & D5 — Chia sẻ link vào team (hỗ trợ hạn sử dụng)',
    description:
      'Chia sẻ một link file vào team, hỗ trợ đặt thời hạn hết hạn (D5). Chủ link hoặc Quản trị viên/Chủ team có quyền thực hiện.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiResponse({
    status: 201,
    description: 'Chia sẻ link vào team thành công',
    type: TeamLinkResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ hoặc expires_at không đúng' })
  @ApiResponse({ status: 403, description: 'Không có quyền chia sẻ link vào team này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team hoặc link' })
  @ApiResponse({ status: 409, description: 'Link này đã được chia sẻ vào team rồi' })
  shareLinkToTeam(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ShareLinkTeamDto,
  ): Promise<TeamLinkResponseDto> {
    const baseUrl = this.getBaseUrl(req);
    return this.teamsService.shareLinkToTeam(req.user.id, id, dto, baseUrl);
  }

  @Delete(':id/links/:linkId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'D4 — Gỡ link khỏi team',
    description:
      'Gỡ một link chia sẻ ra khỏi team (chỉ hủy liên kết team, không xóa file gốc). Chủ link hoặc Quản trị viên/Chủ team có quyền thực hiện.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiParam({ name: 'linkId', type: Number, description: 'ID của link cần gỡ' })
  @ApiResponse({ status: 200, description: 'Gỡ link khỏi team thành công' })
  @ApiResponse({ status: 403, description: 'Không có quyền gỡ link khỏi team' })
  @ApiResponse({ status: 404, description: 'Link chưa được chia sẻ trong team' })
  removeLinkFromTeam(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('linkId', ParseIntPipe) linkId: number,
  ): Promise<{ message: string }> {
    return this.teamsService.removeLinkFromTeam(req.user.id, id, linkId);
  }

  @Get(':id/links/:linkId/qr')
  @ApiOperation({
    summary: 'D5 — Lấy mã QR chia sẻ link team (Data URL base64)',
    description:
      'Sinh mã QR code trực tiếp (runtime) chứa đường dẫn tải link trong team. Dùng để quét bằng camera điện thoại hoặc hiển thị ảnh trên web.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiParam({ name: 'linkId', type: Number, description: 'ID của link cần lấy mã QR' })
  @ApiResponse({
    status: 200,
    description: 'Tạo mã QR thành công',
    type: TeamQrResponseDto,
  })
  @ApiResponse({ status: 403, description: 'Bạn không phải là thành viên của team này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy link trong team' })
  getTeamLinkQr(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('linkId', ParseIntPipe) linkId: number,
  ): Promise<TeamQrResponseDto> {
    const baseUrl = this.getBaseUrl(req);
    return this.teamsService.getTeamLinkQr(req.user.id, id, linkId, baseUrl);
  }

  @Get(':id/links/:linkId/qr/image')
  @ApiOperation({
    summary: 'D5 — Xem / Tải trực tiếp file ảnh mã QR (image/png)',
    description:
      'Trả về trực tiếp luồng nhị phân file ảnh PNG của mã QR. Có thể nhúng trực tiếp vào thẻ <img src="..."> hoặc mở xem trên tab mới.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiParam({ name: 'linkId', type: Number, description: 'ID của link' })
  @ApiResponse({ status: 200, description: 'File ảnh mã QR PNG' })
  @ApiResponse({ status: 403, description: 'Bạn không phải là thành viên của team này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy link trong team' })
  async getTeamLinkQrImage(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('linkId', ParseIntPipe) linkId: number,
    @Res() res: Response,
  ): Promise<void> {
    const baseUrl = this.getBaseUrl(req);
    const buffer = await this.teamsService.getTeamLinkQrBuffer(req.user.id, id, linkId, baseUrl);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `inline; filename="qr-team-${id}-link-${linkId}.png"`);
    res.send(buffer);
  }

  private getBaseUrl(req: AuthenticatedRequest): string {
    if (process.env.APP_URL) {
      return process.env.APP_URL.replace(/\/$/, '');
    }
    const protocol = req.protocol ?? 'http';
    const host = req.get('host') ?? 'localhost:3000';
    return `${protocol}://${host}`;
  }
}
