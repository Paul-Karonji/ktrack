import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  BadRequestException,
  UnauthorizedException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import {
  ObservationsService,
  SubmitObservationsDto,
} from './observations.service';

export interface VerifyHashDto {
  observationId: string;
}

@Controller(['api', ''])
export class ObservationsController {
  constructor(private readonly observationsService: ObservationsService) {}

  /**
   * POST /api/observations (and /observations)
   * Ingests multi-candidate or single-candidate observation with tally sheet photo.
   * Atomically validates observer assignment, computes SHA-256 hash, runs conflict rules,
   * updates any conflicting observations, and records an AuditLog entry.
   */
  @Post('observations')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async submitObservations(
    @Body() body: SubmitObservationsDto,
    @CurrentUser() user: any,
  ) {
    const observerId = user?.id || user?.userId || user?.sub;
    if (!observerId) {
      throw new UnauthorizedException('Observer identity required');
    }

    if (!body || typeof body !== 'object') {
      throw new BadRequestException('Request payload is required');
    }

    return this.observationsService.submitObservations(body, observerId);
  }

  /**
   * GET /api/observations/self (and /observations/self)
   * Returns all observations submitted by the authenticated observer.
   */
  @Get('observations/self')
  @UseGuards(JwtAuthGuard)
  async getSelfObservations(@CurrentUser() user: any) {
    const observerId = user?.id || user?.userId || user?.sub;
    if (!observerId) {
      throw new UnauthorizedException('Observer identity required');
    }

    return this.observationsService.getObservationsByObserver(observerId);
  }

  /**
   * POST /api/system/verify-hash (and /system/verify-hash)
   * Recalculates SHA-256 hash for an observation record and validates tamper integrity.
   */
  @Post('system/verify-hash')
  @HttpCode(HttpStatus.OK)
  async verifyHash(@Body() body: VerifyHashDto) {
    if (!body || typeof body !== 'object' || !body.observationId || typeof body.observationId !== 'string') {
      throw new BadRequestException('observationId is required');
    }

    return this.observationsService.verifyObservationHash(body.observationId);
  }
}
