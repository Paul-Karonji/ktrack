import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TalliesService } from './tallies.service';
import { TalliesController } from './tallies.controller';

@Module({
  imports: [PrismaModule],
  controllers: [TalliesController],
  providers: [TalliesService],
  exports: [TalliesService],
})
export class TalliesModule {}
