import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { AuthModule } from './auth/auth.module';
import { PollingStationsModule } from './polling-stations/polling-stations.module';
import { ConflictsModule } from './conflicts/conflicts.module';
import { TalliesModule } from './tallies/tallies.module';
import { ObservationsModule } from './observations/observations.module';
import { AuditModule } from './audit/audit.module';
import { AdminModule } from './admin/admin.module';

@Module({
  imports: [
    PrismaModule,
    StorageModule,
    AuthModule,
    PollingStationsModule,
    ConflictsModule,
    TalliesModule,
    ObservationsModule,
    AuditModule,
    AdminModule,
  ],
})
export class AppModule {}


