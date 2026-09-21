import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PollingStationsService } from './polling-stations.service';
import { PollingStationsController } from './polling-stations.controller';

@Module({
  imports: [PrismaModule],
  controllers: [PollingStationsController],
  providers: [PollingStationsService],
  exports: [PollingStationsService],
})
export class PollingStationsModule {}
