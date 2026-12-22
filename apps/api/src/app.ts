import { ConsoleLogger, Module } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerModule } from '@nestjs/throttler';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './config';
import { Audit } from './common/audit';
import { AuthGuard, Sessions } from './common/auth';
import { Events } from './common/events';
import { SafeExceptionFilter, requestLog } from './common/http';
import { Db } from './common/prisma';
import { Storage } from './common/storage';
import { AccountThrottlerGuard } from './common/throttle';
import { LoginGate } from './common/login-gate';
import { AdminController } from './controllers/admin.controller';
import { AuthController } from './controllers/auth.controller';
import { ObserverController } from './controllers/observer.controller';
import { PublicController } from './controllers/public.controller';
import { Groups } from './groups';
import { Results } from './results';

@Module({
  imports: [
    JwtModule.register({ secret: config.JWT_SECRET, signOptions: { algorithm: 'HS256' } }),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: config.RATE_LIMIT_PER_MINUTE }],
      errorMessage: 'Too many requests. Wait a minute and try again',
    }),
  ],
  controllers: [AuthController, ObserverController, AdminController, PublicController],
  providers: [
    Db,
    Storage,
    Audit,
    Events,
    Sessions,
    LoginGate,
    Groups,
    Results,
    { provide: APP_GUARD, useClass: AccountThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}

export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new ConsoleLogger({ json: config.NODE_ENV === 'production' }),
    bodyParser: false,
    forceCloseConnections: true,
  });
  app.useBodyParser('json', { limit: '64kb' });
  app.set('trust proxy', config.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(requestLog);
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: new URL(config.WEB_ORIGIN).origin, credentials: true });
  app.useGlobalFilters(new SafeExceptionFilter());
  app.enableShutdownHooks();
  return app;
}
