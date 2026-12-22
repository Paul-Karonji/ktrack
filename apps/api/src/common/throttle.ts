import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { config } from '../config';
import { SESSION_COOKIE } from './auth';

const jwt = new JwtService({ secret: config.JWT_SECRET });

/**
 * Many observers can share one address (mobile networks, or a proxy that hides
 * it), so limits follow the account when there is one.
 */
@Injectable()
export class AccountThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Request): Promise<string> {
    // A session cookie must not buy a fresh allowance for creating or guessing accounts.
    if (req.path.endsWith('/auth/signup')) return String(req.ip);
    if (req.path.endsWith('/auth/login')) return `${req.ip}|${String(req.body?.username ?? '').slice(0, 50).toLowerCase()}`;
    const token: string | undefined = req.cookies?.[SESSION_COOKIE];
    if (token) {
      try {
        return `user:${jwt.verify<{ sub: string }>(token, { algorithms: ['HS256'] }).sub}`;
      } catch {
        /* fall through to the address */
      }
    }
    return String(req.ip);
  }
}
