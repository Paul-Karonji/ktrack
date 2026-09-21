import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import {
  PollingStationsService,
  CreatePollingStationInput,
} from './polling-stations.service';

export interface AssignObserverPayload {
  pollingStationId: string;
}

@Controller(['api', ''])
export class PollingStationsController {
  constructor(
    private readonly pollingStationsService: PollingStationsService,
  ) {}

  /**
   * GET /api/polling-stations/assigned (and /polling-stations/assigned)
   * Authenticated observer endpoint returning stations assigned to @CurrentUser().
   */
  @Get('polling-stations/assigned')
  @UseGuards(JwtAuthGuard)
  async getAssignedStations(@CurrentUser() user: any) {
    const observerId = user?.id || user?.userId || user?.sub;
    if (!observerId) {
      throw new UnauthorizedException('Observer identity required');
    }
    return this.pollingStationsService.getAssignedStations(observerId);
  }

  /**
   * GET /api/polling-stations (and /polling-stations)
   * Public or authenticated. Returns all registered polling stations.
   */
  @Get('polling-stations')
  async listStations() {
    return this.pollingStationsService.listStations();
  }

  /**
   * GET /api/polling-stations/:id (and /polling-stations/:id)
   * Public or authenticated. Returns a specific polling station by ID.
   */
  @Get('polling-stations/:id')
  async getStationById(@Param('id') id: string) {
    const station = await this.pollingStationsService.getStationById(id);
    if (!station) {
      throw new NotFoundException(`Polling station with ID "${id}" not found`);
    }
    return station;
  }

  /**
   * POST /api/polling-stations (and /polling-stations)
   * Authenticated (Observer or Admin). Creates a new station with:
   * { name, county?, ward?, registeredVoters? }
   */
  @Post('polling-stations')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async createStation(
    @Body() body: CreatePollingStationInput,
    @CurrentUser() user: any,
  ) {
    const userId = user?.id || user?.userId || user?.sub;
    if (!userId) {
      throw new UnauthorizedException('Authenticated user identity required');
    }

    if (!body || typeof body !== 'object') {
      throw new BadRequestException('Request body is required');
    }

    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
      throw new BadRequestException('Polling station name is required');
    }

    if (
      body.registeredVoters !== undefined &&
      body.registeredVoters !== null &&
      (typeof body.registeredVoters !== 'number' || body.registeredVoters < 0)
    ) {
      throw new BadRequestException(
        'registeredVoters must be a non-negative number',
      );
    }

    return this.pollingStationsService.createStation(body, userId);
  }

  /**
   * POST /api/observer-polling-station (and /observer-polling-station, /api/polling-stations/assign)
   * Authenticated. Assigns observer to station { pollingStationId }.
   * Computes SHA-256 hash of assignment.
   * Rejects non-existent station with 404. Idempotently returns existing assignment if already assigned.
   */
  @Post(['observer-polling-station', 'polling-stations/assign'])
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async assignObserver(
    @Body() body: AssignObserverPayload,
    @CurrentUser() user: any,
  ) {
    const observerId = user?.id || user?.userId || user?.sub;
    if (!observerId) {
      throw new UnauthorizedException(
        'Authenticated observer identity required',
      );
    }

    if (
      !body ||
      typeof body !== 'object' ||
      !body.pollingStationId ||
      typeof body.pollingStationId !== 'string' ||
      !body.pollingStationId.trim()
    ) {
      throw new BadRequestException('pollingStationId is required');
    }

    return this.pollingStationsService.assignObserver(
      observerId,
      body.pollingStationId.trim(),
    );
  }
}
