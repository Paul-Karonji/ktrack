import {
  Controller,
  Get,
  Query,
  Sse,
  BadRequestException,
  MessageEvent,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { TalliesService } from './tallies.service';

@Controller(['api', ''])
export class TalliesController {
  constructor(private readonly talliesService: TalliesService) {}

  /**
   * GET /api/tallies?stationId=&position= (and /tallies)
   * Public or authenticated endpoint returning tally of votes for a position.
   * If stationId (or pollingStationId) is specified, returns station-specific tally;
   * otherwise returns aggregated overall tally across all reporting stations.
   * Formula: strictly sums votes where status = 'VALID'. Excludes CONFLICT, SUSPICIOUS, INVALID.
   */
  @Get('tallies')
  async getTallies(
    @Query('position') position?: string,
    @Query('stationId') stationId?: string,
    @Query('pollingStationId') pollingStationId?: string,
  ) {
    if (!position || !position.trim()) {
      throw new BadRequestException('position query parameter is required');
    }

    const targetStationId = stationId?.trim() || pollingStationId?.trim();
    if (targetStationId) {
      return this.talliesService.getStationTally(targetStationId, position.trim());
    }

    return this.talliesService.getOverallTally(position.trim());
  }

  /**
   * GET /api/admin/tallies?position= (and /admin/tallies)
   * Aggregated official tally across all stations for a position.
   */
  @Get('admin/tallies')
  async getAdminTallies(
    @Query('position') position?: string,
    @Query('stationId') stationId?: string,
    @Query('pollingStationId') pollingStationId?: string,
  ) {
    if (!position || !position.trim()) {
      throw new BadRequestException('position query parameter is required');
    }

    const targetStationId = stationId?.trim() || pollingStationId?.trim();
    if (targetStationId) {
      return this.talliesService.getStationTally(targetStationId, position.trim());
    }

    return this.talliesService.getOverallTally(position.trim());
  }

  /**
   * GET /api/tallies/stream (and /tallies/stream)
   * Server-Sent Events (SSE) endpoint emitting live push notifications when tallies are updated.
   * Emits: { type: 'TALLY_UPDATED', position: string, timestamp: string }
   */
  @Sse('tallies/stream')
  streamTallies(): Observable<MessageEvent> {
    return this.talliesService.getTallyStream();
  }
}
