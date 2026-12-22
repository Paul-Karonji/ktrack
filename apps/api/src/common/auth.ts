import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Role, SessionUser } from '@votewatch/shared';
import { config } from '../config';
import { Db } from './prisma';

export const SESSION_COOKIE = 'vw_session';
export const CSRF_COOKIE = 'vw_csrf';
const DEVICE_COOKIE = 'vw_device';
const DEVICE_SECONDS = 90 * 24 * 60 * 60;
const SESSION_SECONDS = 8 * 60 * 60;

const PUBLIC = 'vw:public';
const ROLE = 'vw:role';
const ALLOW_PASSWORD_CHANGE = 'vw:pwchange';

/** Routes need a session unless marked public. */
export const Public = () => SetMetadata(PUBLIC, true);
export const RequireRole = (role: Role) => SetMetadata(ROLE, role);
export const AllowBeforePasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE, true);
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): SessionUser => ctx.switchToHttp().getRequest().user,
);

@Injectable()
export class Sessions {
  constructor(private readonly jwt: JwtService) {}

  start(res: Response, userId: string, tokenVersion: number): void {
    const token = this.jwt.sign({ sub: userId, tv: tokenVersion }, { expiresIn: SESSION_SECONDS });
    const base = { secure: config.cookieSecure, sameSite: 'strict' as const, path: '/', maxAge: SESSION_SECONDS * 1000 };
    res.cookie(SESSION_COOKIE, token, { ...base, httpOnly: true });
    res.cookie(CSRF_COOKIE, randomBytes(24).toString('base64url'), { ...base, httpOnly: false });
  }

  /** Marks a browser that has signed in to this account before. Grants nothing by itself. */
  rememberDevice(res: Response, userId: string): void {
    res.cookie(DEVICE_COOKIE, this.jwt.sign({ device: userId }, { expiresIn: DEVICE_SECONDS }), {
      secure: config.cookieSecure,
      sameSite: 'strict',
      httpOnly: true,
      path: '/api/auth',
      maxAge: DEVICE_SECONDS * 1000,
    });
  }

  knownDevice(req: Request, userId: string): boolean {
    try {
      return this.jwt.verify<{ device?: string }>(req.cookies?.[DEVICE_COOKIE] ?? '', { algorithms: ['HS256'] }).device === userId;
    } catch {
      return false;
    }
  }

  end(res: Response): void {
    const base = { secure: config.cookieSecure, sameSite: 'strict' as const, path: '/' };
    res.clearCookie(SESSION_COOKIE, base);
    res.clearCookie(CSRF_COOKIE, base);
  }
}

function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Global guard: CSRF first, then the session. The user is re-read on every
 * request so that suspension and password resets take effect immediately.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly db: Db,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: SessionUser }>();
    const meta = <T>(key: string) => this.reflector.getAllAndOverride<T>(key, [ctx.getHandler(), ctx.getClass()]);

    const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const origin = req.headers.origin;
    if (unsafe && origin && origin !== new URL(config.WEB_ORIGIN).origin) {
      throw new ForbiddenException('Cross-site request blocked');
    }
    if (meta<boolean>(PUBLIC)) return true;

    const token: string | undefined = req.cookies?.[SESSION_COOKIE];
    if (!token) throw new UnauthorizedException('Please sign in');
    let payload: { sub: string; tv: number };
    try {
      payload = this.jwt.verify(token, { algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException('Your session has expired. Please sign in again');
    }
    // Other tokens signed with the same secret are not sessions.
    if (typeof payload.sub !== 'string') throw new UnauthorizedException('Please sign in');
    const user = await this.db.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.tokenVersion !== payload.tv || user.status === 'SUSPENDED' || user.status === 'REJECTED') {
      throw new UnauthorizedException('Your session is no longer valid. Please sign in again');
    }

    if (unsafe) {
      const header = String(req.headers['x-csrf-token'] ?? '');
      const cookie = String(req.cookies?.[CSRF_COOKIE] ?? '');
      if (!cookie || !sameString(header, cookie)) throw new ForbiddenException('Security token missing. Reload the page');
    }

    const role = meta<Role>(ROLE);
    if (role && user.role !== role) throw new ForbiddenException('You do not have access to this');
    if (user.mustChangePassword && !meta<boolean>(ALLOW_PASSWORD_CHANGE)) {
      throw new ForbiddenException('Change your temporary password first');
    }
    req.user = {
      id: user.id,
      username: user.username,
      role: user.role,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
    };
    return true;
  }
}
