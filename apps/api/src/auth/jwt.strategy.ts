import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Role } from '@votewatch/shared';

export interface JwtPayload {
  sub: string;
  username: string;
  role: Role | string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'votewatch-jwt-secret-key-2026',
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload || !payload.sub || !payload.username) {
      throw new UnauthorizedException('Invalid or malformed token payload');
    }

    return {
      id: payload.sub,
      userId: payload.sub,
      sub: payload.sub,
      username: payload.username,
      role: payload.role,
    };
  }
}
