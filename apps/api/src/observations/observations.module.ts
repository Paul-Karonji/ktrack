import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PollingStationsModule } from '../polling-stations/polling-stations.module';
import { ConflictsModule } from '../conflicts/conflicts.module';
import { ObservationsService } from './observations.service';
import { ObservationsController } from './observations.controller';

@Module({
  imports: [PrismaModule, PollingStationsModule, ConflictsModule],
  controllers: [ObservationsController],
  providers: [ObservationsService],
  exports: [ObservationsService],
})
export class ObservationsModule {}
