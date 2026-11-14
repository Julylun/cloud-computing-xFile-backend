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
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { AddMemberDto } from './dto/add-member.dto.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import { SearchTeamsDto } from './dto/search-teams.dto.js';
import { TeamResponseDto } from './dto/team-response.dto.js';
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

  @Get(':id')
  @ApiOperation({
    summary: 'Chi tiết team',
    description:
      'Xem thông tin chi tiết 1 team kèm danh sách thành viên. Chỉ thành viên của team mới xem được.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiResponse({ status: 200, description: 'Lấy chi tiết team thành công', type: TeamResponseDto })
  @ApiResponse({ status: 403, description: 'Bạn không phải thành viên của team này' })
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
    summary: 'D3 — Thêm thành viên vào team',
    description:
      'Thêm 1 người dùng (theo email) vào team. Chỉ chủ sở hữu (owner) của team mới có quyền thực hiện.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiResponse({ status: 201, description: 'Thêm thành viên thành công', type: TeamResponseDto })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ' })
  @ApiResponse({ status: 403, description: 'Chỉ chủ sở hữu team mới có quyền thêm thành viên' })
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
    summary: 'D3 — Xóa thành viên khỏi team',
    description:
      'Xóa 1 thành viên khỏi team. Chỉ chủ sở hữu (owner) của team mới có quyền thực hiện. Không thể tự xóa chính owner.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiParam({ name: 'userId', type: Number, description: 'ID của thành viên cần xóa' })
  @ApiResponse({ status: 200, description: 'Xóa thành viên thành công', type: TeamResponseDto })
  @ApiResponse({ status: 400, description: 'Không thể xóa chủ sở hữu khỏi team' })
  @ApiResponse({ status: 403, description: 'Chỉ chủ sở hữu team mới có quyền xóa thành viên' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team hoặc thành viên' })
  removeMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
  ): Promise<TeamResponseDto> {
    return this.teamsService.removeMember(req.user.id, id, userId);
  }

  @Delete(':id/leave')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'D3 — Rời khỏi team',
    description:
      'Thành viên tự rời khỏi team. Chủ sở hữu không thể rời mà phải xóa team.',
  })
  @ApiParam({ name: 'id', type: Number, description: 'ID của team' })
  @ApiResponse({ status: 200, description: 'Rời team thành công' })
  @ApiResponse({ status: 400, description: 'Chủ sở hữu không thể rời team' })
  @ApiResponse({ status: 403, description: 'Bạn không phải thành viên của team này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy team' })
  leaveTeam(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ message: string }> {
    return this.teamsService.leaveTeam(req.user.id, id);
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
}
