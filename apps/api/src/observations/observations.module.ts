import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PollingStationsModule } from '../polling-stations/polling-stations.module';
import { ConflictsModule } from '../conflicts/conflicts.module';
import { TalliesModule } from '../tallies/tallies.module';
import { ObservationsService } from './observations.service';
import { ObservationsController } from './observations.controller';

@Module({
  imports: [PrismaModule, PollingStationsModule, ConflictsModule, TalliesModule],
  controllers: [ObservationsController],
  providers: [ObservationsService],
  exports: [ObservationsService],
})
export class ObservationsModule {}
