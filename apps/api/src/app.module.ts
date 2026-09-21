import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { AuthModule } from './auth/auth.module';
import { PollingStationsModule } from './polling-stations/polling-stations.module';

@Module({
  imports: [PrismaModule, StorageModule, AuthModule, PollingStationsModule],
})
export class AppModule {}

