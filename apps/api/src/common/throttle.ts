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
    // The matched route, not the typed path: routing ignores case and trailing slashes.
    const route = (req.route as { path?: string } | undefined)?.path ?? '';
    if (route.endsWith('/auth/signup')) return String(req.ip);
    // Normalised as the schema does, so spacing cannot open a new bucket.
    if (route.endsWith('/auth/login')) {
      // Runs before validation, so the body may be anything.
      const username: unknown = req.body?.username;
      return `${req.ip}|${typeof username === 'string' ? username.trim().toLowerCase().slice(0, 50) : ''}`;
    }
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
