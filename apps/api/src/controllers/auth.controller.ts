import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import * as bcrypt from 'bcrypt';
import type { Request, Response } from 'express';
import { ChangePasswordSchema, LoginSchema, SessionUser, SignupSchema } from '@votewatch/shared';
import { z } from 'zod';
import { config } from '../config';
import { Audit } from '../common/audit';
import { AllowBeforePasswordChange, CurrentUser, Public, Sessions } from '../common/auth';
import { ZodPipe } from '../common/http';
import { LOCK_MINUTES, LoginGate } from '../common/login-gate';
import { Db, isUniqueViolation } from '../common/prisma';

/** Failures from all addresses together before the account itself pauses. */
const ACCOUNT_ATTEMPTS = 50;
export const BCRYPT_ROUNDS = 12;
// Compared against when the username does not exist, to even out timing.
const DUMMY_HASH = bcrypt.hashSync('no-such-account', BCRYPT_ROUNDS);
const SIGNUP_LIMIT = { default: { limit: config.SIGNUPS_PER_HOUR, ttl: 60 * 60_000 } };
const AUTH_LIMIT = { default: { limit: config.AUTH_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } };

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly db: Db,
    private readonly sessions: Sessions,
    private readonly audit: Audit,
    private readonly gate: LoginGate,
  ) {}

  /** New accounts stay PENDING until an administrator approves them. */
  @Public()
  @Throttle(SIGNUP_LIMIT)
  @Post('signup')
  async signup(
    @Body(new ZodPipe(SignupSchema)) body: z.output<typeof SignupSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    try {
      const user = await this.db.tx(async (tx) => {
        const created = await tx.user.create({ data: { username: body.username, passwordHash } });
        await this.audit.append(tx, { actorId: created.id, action: 'SIGNUP', targetType: 'User', targetId: created.id });
        return created;
      });
      this.sessions.start(res, user.id, user.tokenVersion);
      this.sessions.rememberDevice(res, user.id);
      return { id: user.id, username: user.username, role: user.role, status: user.status, mustChangePassword: false };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('That username is already taken');
      throw error;
    }
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(LoginSchema)) body: z.output<typeof LoginSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const found = await this.db.user.findUnique({ where: { username: body.username } });
    // A device that signed in before has its own allowance, so a stranger who
    // shares its address cannot lock the account holder out.
    const known = !!found && this.sessions.knownDevice(req, found.id);
    const source = known ? 'known-device' : (req.ip ?? '');
    const locked = () => new HttpException(`Too many failed attempts. Try again in ${LOCK_MINUTES} minutes`, 429);
    // Known devices have a separate ceiling: strangers cannot use it up, and it
    // still bounds how many password hashes one address can ask for.
    const bucket = `${known ? 'known' : 'new'}:${req.ip ?? ''}`;
    if (!this.gate.enterAddress(bucket, config.LOGINS_PER_ADDRESS_PER_MINUTE)) {
      throw new HttpException('Too many sign-in attempts from your network. Wait a minute', 429);
    }
    if (!this.gate.enter(body.username, source)) throw locked();
    const refused = () =>
      this.gate.isExhausted(body.username, source) ? locked() : new UnauthorizedException('Wrong username or password');

    if (!found) {
      await bcrypt.compare(body.password, DUMMY_HASH);
      throw refused();
    }
    // A second, much higher limit stops guessing spread over many addresses.
    if (!known && found.lockedUntil && found.lockedUntil > new Date()) throw locked();

    if (!(await bcrypt.compare(body.password, found.passwordHash))) {
      const { failedLogins } = await this.db.user.update({ where: { id: found.id }, data: { failedLogins: { increment: 1 } } });
      if (failedLogins >= ACCOUNT_ATTEMPTS) {
        await this.db.tx(async (tx) => {
          await tx.user.update({
            where: { id: found.id },
            data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
          });
          await this.audit.append(tx, { actorId: null, action: 'LOGIN_LOCKED', targetType: 'User', targetId: found.id });
        });
      }
      throw refused();
    }

    this.gate.clear(found.username);
    await this.db.user.update({ where: { id: found.id }, data: { failedLogins: 0, lockedUntil: null } });
    if (found.status === 'SUSPENDED' || found.status === 'REJECTED') {
      throw new ForbiddenException('This account has been disabled. Contact your coordinator');
    }
    this.sessions.start(res, found.id, found.tokenVersion);
    this.sessions.rememberDevice(res, found.id);
    const { id, username, role, status, mustChangePassword } = found;
    return { id, username, role, status, mustChangePassword };
  }

  @AllowBeforePasswordChange()
  @Get('me')
  me(@CurrentUser() user: SessionUser): SessionUser {
    return user;
  }

  /** Signs the account out everywhere, so a copied cookie stops working. */
  @AllowBeforePasswordChange()
  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: SessionUser, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.db.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } });
    this.sessions.end(res);
  }

  @AllowBeforePasswordChange()
  @Throttle(AUTH_LIMIT)
  @Post('password')
  @HttpCode(204)
  async changePassword(
    @CurrentUser() user: SessionUser,
    @Body(new ZodPipe(ChangePasswordSchema)) body: z.output<typeof ChangePasswordSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    // Each try costs a password hash, so many accounts cannot multiply them.
    if (!this.gate.enterAddress(`password:${req.ip ?? ''}`, config.LOGINS_PER_ADDRESS_PER_MINUTE)) {
      throw new HttpException('Too many attempts from your network. Wait a minute', 429);
    }
    const current = await this.db.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await bcrypt.compare(body.currentPassword, current.passwordHash))) {
      throw new ForbiddenException('Your current password is wrong');
    }
    if (body.currentPassword === body.newPassword) throw new ConflictException('Choose a password you have not just used');
    const passwordHash = await bcrypt.hash(body.newPassword, BCRYPT_ROUNDS);
    const updated = await this.db.tx(async (tx) => {
      const row = await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false, tokenVersion: { increment: 1 } },
      });
      await this.audit.append(tx, { actorId: user.id, action: 'PASSWORD_CHANGED', targetType: 'User', targetId: user.id });
      return row;
    });
    this.sessions.start(res, updated.id, updated.tokenVersion);
  }
}
