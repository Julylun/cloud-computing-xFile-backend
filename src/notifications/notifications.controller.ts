import {
  Controller,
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
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import {
  NotificationListResponseDto,
} from './dto/notification-response.dto.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Notifications')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách thông báo của người dùng hiện tại',
    description:
      'Lấy toàn bộ thông báo thật (chào mừng, lời mời tham gia nhóm, chia sẻ file/team, link sắp hết hạn) kèm số lượng chưa đọc.',
  })
  @ApiQuery({
    name: 'unread',
    required: false,
    type: Boolean,
    description: 'Truyền true để chỉ lấy thông báo chưa đọc',
  })
  @ApiResponse({ status: 200, type: NotificationListResponseDto })
  getMyNotifications(
    @Req() req: AuthenticatedRequest,
    @Query('unread') unread?: string,
  ): Promise<NotificationListResponseDto> {
    return this.notificationsService.getMyNotifications(req.user.id, unread === 'true');
  }

  @Get('unread-count')
  @ApiOperation({
    summary: 'Số lượng thông báo chưa đọc',
    description: 'Kiểm tra đồng thời các link sắp hết hạn trong 24h và trả về số thông báo chưa đọc.',
  })
  @ApiResponse({ status: 200 })
  getUnreadCount(@Req() req: AuthenticatedRequest): Promise<{ unread_count: number }> {
    return this.notificationsService.getUnreadCount(req.user.id);
  }

  @Patch('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đánh dấu tất cả thông báo là đã đọc' })
  markAllAsRead(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ updated_count: number; unread_count: number }> {
    return this.notificationsService.markAllAsRead(req.user.id);
  }

  @Patch(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Đánh dấu một thông báo là đã đọc' })
  markAsRead(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notificationsService.markAsRead(req.user.id, id);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Chấp nhận lời mời tham gia nhóm từ thông báo' })
  acceptTeamInvite(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notificationsService.acceptTeamInvite(req.user.id, id);
  }

  @Post(':id/decline')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Từ chối lời mời tham gia nhóm từ thông báo' })
  declineTeamInvite(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notificationsService.declineTeamInvite(req.user.id, id);
  }
}
