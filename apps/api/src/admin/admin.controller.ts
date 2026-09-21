import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  UnauthorizedException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Role } from '@votewatch/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import {
  AdminService,
  ObservationFilterQuery,
  UpdateObservationStatusDto,
} from './admin.service';

@Controller(['api/admin', 'admin'])
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /**
   * GET /api/admin/observations (and /admin/observations)
   * Protected: Admin only.
   * Query filters: pollingStationId, stationId, position, candidateName, status.
   * Returns observation records with station details, observer username, photoUrl, status, votes, timestamp, hash.
   */
  @Get('observations')
  async getObservations(
    @Query('pollingStationId') pollingStationId?: string,
    @Query('stationId') stationId?: string,
    @Query('position') position?: string,
    @Query('candidateName') candidateName?: string,
    @Query('status') status?: string,
  ) {
    const filters: ObservationFilterQuery = {
      pollingStationId,
      stationId,
      position,
      candidateName,
      status,
    };
    return this.adminService.getObservations(filters);
  }

  /**
   * PATCH /api/admin/observations/:id (and /admin/observations/:id)
   * Protected: Admin only.
   * Body validated by UpdateObservationStatusSchema: { status: 'VALID' | 'SUSPICIOUS' | 'INVALID', comment: string }.
   * Updates observation status, writes SHA-256 hashed entry to AuditLog, and triggers real-time SSE tally update.
   * Returns { status: 'success', observation }.
   */
  @Patch('observations/:id')
  @HttpCode(HttpStatus.OK)
  async updateObservationStatus(
    @Param('id') id: string,
    @Body() body: UpdateObservationStatusDto,
    @CurrentUser() user: any,
  ) {
    const adminId = user?.id || user?.userId || user?.sub;
    if (!adminId) {
      throw new UnauthorizedException('Admin identity required');
    }

    return this.adminService.updateObservationStatus(id, body, adminId);
  }

  /**
   * GET /api/admin/conflicts (and /admin/conflicts)
   * Protected: Admin only.
   * Returns all active and historical conflicts with full nested details for observation1 and observation2.
   */
  @Get('conflicts')
  async getConflicts() {
    return this.adminService.getConflicts();
  }

  /**
   * GET /api/admin/audit-logs (and /admin/audit-logs)
   * Protected: Admin only.
   * Returns audit logs sorted by timestamp descending.
   */
  @Get('audit-logs')
  async getAuditLogs(@Query('limit') limit?: string) {
    const parsedLimit = limit ? parseInt(limit, 10) : undefined;
    return this.adminService.getAuditLogs(
      isNaN(parsedLimit as number) ? undefined : parsedLimit,
    );
  }
}
