import {
  Injectable,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import {
  Role,
  ObserverSignup,
  AdminLogin,
  calculateUserHash,
} from '@votewatch/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface AuthObserverResponse {
  observerId: string;
  token: string;
  username: string;
  role: Role | string;
}

export interface AuthAdminResponse {
  adminId: string;
  token: string;
  username: string;
  role: Role | string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  /**
   * Registers a new anonymous observer.
   * - Checks for username uniqueness (throws 409 Conflict if duplicate)
   * - Hashes the password using bcrypt
   * - Calculates deterministic SHA-256 identity hash
   * - Issues a signed JWT with { sub: userId, username, role: 'OBSERVER' }
   */
  async signupObserver(dto: ObserverSignup): Promise<AuthObserverResponse> {
    const existingUser = await this.prisma.user.findUnique({
      where: { username: dto.username },
    });

    if (existingUser) {
      throw new ConflictException(`Username "${dto.username}" is already taken`);
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const createdAt = new Date();
    const hash = calculateUserHash({
      username: dto.username,
      role: Role.OBSERVER,
      createdAt,
    });

    const user = await this.prisma.user.create({
      data: {
        username: dto.username,
        passwordHash,
        role: Role.OBSERVER,
        createdAt,
        hash,
      },
    });

    const token = this.jwtService.sign({
      sub: user.id,
      username: user.username,
      role: Role.OBSERVER,
    });

    return {
      observerId: user.id,
      token,
      username: user.username,
      role: user.role,
    };
  }

  /**
   * Authenticates an observer with username and password.
   * - Verifies existence and OBSERVER role
   * - Verifies bcrypt password hash
   * - Returns JWT and observer identity
   */
  async loginObserver(dto: ObserverSignup): Promise<AuthObserverResponse> {
    const user = await this.prisma.user.findUnique({
      where: { username: dto.username },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.role !== Role.OBSERVER) {
      throw new UnauthorizedException('Access denied: account is not an observer');
    }

    const token = this.jwtService.sign({
      sub: user.id,
      username: user.username,
      role: Role.OBSERVER,
    });

    return {
      observerId: user.id,
      token,
      username: user.username,
      role: user.role,
    };
  }

  /**
   * Authenticates an administrator with username and password.
   * - Verifies existence and ADMIN role
   * - Verifies bcrypt password hash
   * - Returns JWT and admin identity
   */
  async loginAdmin(dto: AdminLogin): Promise<AuthAdminResponse> {
    const user = await this.prisma.user.findUnique({
      where: { username: dto.username },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.role !== Role.ADMIN) {
      throw new UnauthorizedException('Access denied: account is not an administrator');
    }

    const token = this.jwtService.sign({
      sub: user.id,
      username: user.username,
      role: Role.ADMIN,
    });

    return {
      adminId: user.id,
      token,
      username: user.username,
      role: user.role,
    };
  }
}
