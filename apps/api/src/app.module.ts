import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { AuthModule } from './auth/auth.module';
import { PollingStationsModule } from './polling-stations/polling-stations.module';
import { ConflictsModule } from './conflicts/conflicts.module';
import { ObservationsModule } from './observations/observations.module';

@Module({
  imports: [
    PrismaModule,
    StorageModule,
    AuthModule,
    PollingStationsModule,
    ConflictsModule,
    ObservationsModule,
  ],
})
export class AppModule {}


