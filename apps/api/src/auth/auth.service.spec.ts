import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Role, calculateUserHash } from '@votewatch/shared';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { RolesGuard } from './roles.guard';
import { ROLES_KEY } from './roles.decorator';
import { PrismaService } from '../prisma/prisma.service';

describe('AuthService', () => {
  let authService: AuthService;
  let mockPrisma: any;
  let jwtService: JwtService;

  const JWT_SECRET = 'test-jwt-secret-vote-watch-2026';

  beforeEach(() => {
    mockPrisma = {
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
    };

    jwtService = new JwtService({
      secret: JWT_SECRET,
      signOptions: { expiresIn: '24h' },
    });

    authService = new AuthService(
      mockPrisma as unknown as PrismaService,
      jwtService,
    );
  });

  describe('Observer Signup', () => {
    it('creates user with hashed password and SHA-256 identity hash, issuing valid JWT', async () => {
      const signupDto = {
        username: 'observer_alpha',
        password: 'securePassword123!',
      };

      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockImplementation(async ({ data }: any) => {
        return {
          id: 'obs-uuid-1234',
          ...data,
          updatedAt: data.createdAt,
        };
      });

      const result = await authService.signupObserver(signupDto);

      // Verify user lookup for duplicate check
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { username: 'observer_alpha' },
      });

      // Verify user creation was called
      expect(mockPrisma.user.create).toHaveBeenCalledTimes(1);
      const createCallArg = mockPrisma.user.create.mock.calls[0][0].data;

      expect(createCallArg.username).toBe('observer_alpha');
      expect(createCallArg.role).toBe(Role.OBSERVER);

      // Verify password was hashed with bcrypt (never stored plaintext)
      expect(createCallArg.passwordHash).not.toBe(signupDto.password);
      const passwordMatch = await bcrypt.compare(
        signupDto.password,
        createCallArg.passwordHash,
      );
      expect(passwordMatch).toBe(true);

      // Verify SHA-256 identity hash was calculated deterministically
      const expectedHash = calculateUserHash({
        username: createCallArg.username,
        role: Role.OBSERVER,
        createdAt: createCallArg.createdAt,
      });
      expect(createCallArg.hash).toBe(expectedHash);

      // Verify return value structure
      expect(result).toEqual({
        observerId: 'obs-uuid-1234',
        token: expect.any(String),
        username: 'observer_alpha',
        role: Role.OBSERVER,
      });

      // Verify decoded JWT token payload
      const decoded: any = jwtService.verify(result.token);
      expect(decoded.sub).toBe('obs-uuid-1234');
      expect(decoded.username).toBe('observer_alpha');
      expect(decoded.role).toBe(Role.OBSERVER);
    });

    it('rejects duplicate usernames with ConflictException (409)', async () => {
      const signupDto = {
        username: 'existing_observer',
        password: 'password123',
      };

      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'existing-id',
        username: 'existing_observer',
      });

      await expect(authService.signupObserver(signupDto)).rejects.toThrow(
        ConflictException,
      );

      expect(mockPrisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('Observer Login', () => {
    it('verifies password and returns JWT token for valid credentials', async () => {
      const loginDto = {
        username: 'observer_beta',
        password: 'correctPassword456',
      };

      const hashedPassword = await bcrypt.hash(loginDto.password, 10);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'obs-uuid-5678',
        username: 'observer_beta',
        passwordHash: hashedPassword,
        role: Role.OBSERVER,
        createdAt: new Date(),
        hash: 'dummy-hash',
      });

      const result = await authService.loginObserver(loginDto);

      expect(result).toEqual({
        observerId: 'obs-uuid-5678',
        token: expect.any(String),
        username: 'observer_beta',
        role: Role.OBSERVER,
      });

      const decoded: any = jwtService.verify(result.token);
      expect(decoded.sub).toBe('obs-uuid-5678');
      expect(decoded.username).toBe('observer_beta');
      expect(decoded.role).toBe(Role.OBSERVER);
    });

    it('fails with wrong password (UnauthorizedException 401)', async () => {
      const loginDto = {
        username: 'observer_beta',
        password: 'wrongPassword',
      };

      const hashedPassword = await bcrypt.hash('actualPassword', 10);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'obs-uuid-5678',
        username: 'observer_beta',
        passwordHash: hashedPassword,
        role: Role.OBSERVER,
        createdAt: new Date(),
        hash: 'dummy-hash',
      });

      await expect(authService.loginObserver(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('fails when user does not exist (UnauthorizedException 401)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.loginObserver({
          username: 'nonexistent',
          password: 'password123',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('fails when user does not have OBSERVER role (UnauthorizedException 401)', async () => {
      const password = 'adminPassword123';
      const hashedPassword = await bcrypt.hash(password, 10);

      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'admin-id',
        username: 'admin_user',
        passwordHash: hashedPassword,
        role: Role.ADMIN,
        createdAt: new Date(),
        hash: 'dummy-hash',
      });

      await expect(
        authService.loginObserver({
          username: 'admin_user',
          password,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('Admin Login', () => {
    it('validates admin role and returns JWT token for valid credentials', async () => {
      const adminDto = {
        username: 'system_admin',
        password: 'AdminPassword123!',
      };

      const hashedPassword = await bcrypt.hash(adminDto.password, 10);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'admin-uuid-9999',
        username: 'system_admin',
        passwordHash: hashedPassword,
        role: Role.ADMIN,
        createdAt: new Date(),
        hash: 'admin-hash',
      });

      const result = await authService.loginAdmin(adminDto);

      expect(result).toEqual({
        adminId: 'admin-uuid-9999',
        token: expect.any(String),
        username: 'system_admin',
        role: Role.ADMIN,
      });

      const decoded: any = jwtService.verify(result.token);
      expect(decoded.sub).toBe('admin-uuid-9999');
      expect(decoded.username).toBe('system_admin');
      expect(decoded.role).toBe(Role.ADMIN);
    });

    it('fails for non-admin accounts (UnauthorizedException 401)', async () => {
      const password = 'observerPassword';
      const hashedPassword = await bcrypt.hash(password, 10);

      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'observer-id',
        username: 'just_an_observer',
        passwordHash: hashedPassword,
        role: Role.OBSERVER,
        createdAt: new Date(),
        hash: 'obs-hash',
      });

      await expect(
        authService.loginAdmin({
          username: 'just_an_observer',
          password,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('fails with wrong password for admin (UnauthorizedException 401)', async () => {
      const hashedPassword = await bcrypt.hash('CorrectAdminPassword', 10);

      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'admin-uuid-9999',
        username: 'system_admin',
        passwordHash: hashedPassword,
        role: Role.ADMIN,
        createdAt: new Date(),
        hash: 'admin-hash',
      });

      await expect(
        authService.loginAdmin({
          username: 'system_admin',
          password: 'IncorrectPassword',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('fails when admin user does not exist (UnauthorizedException 401)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.loginAdmin({
          username: 'ghost_admin',
          password: 'password',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  const createMockContext = (user?: any): ExecutionContext => {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  };

  it('allows access if no roles are required on route', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    const context = createMockContext({ role: Role.OBSERVER });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows access if user possesses the required role', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.ADMIN]);
    const context = createMockContext({ id: '1', role: Role.ADMIN });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('throws ForbiddenException if user does not have the required role', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.ADMIN]);
    const context = createMockContext({ id: '2', role: Role.OBSERVER });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('throws ForbiddenException if user object or role is missing', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.OBSERVER]);
    const context = createMockContext(undefined);

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;

  beforeEach(() => {
    strategy = new JwtStrategy();
  });

  it('extracts and returns user identity from valid JWT payload', async () => {
    const payload = {
      sub: 'user-uuid-123',
      username: 'test_user',
      role: Role.OBSERVER,
    };

    const user = await strategy.validate(payload);
    expect(user).toEqual({
      id: 'user-uuid-123',
      userId: 'user-uuid-123',
      sub: 'user-uuid-123',
      username: 'test_user',
      role: Role.OBSERVER,
    });
  });

  it('throws UnauthorizedException if payload is missing sub or username', async () => {
    await expect(strategy.validate({ sub: '', username: '', role: Role.OBSERVER })).rejects.toThrow(
      UnauthorizedException,
    );
  });
});

describe('AuthController', () => {
  let controller: AuthController;
  let mockAuthService: any;

  beforeEach(() => {
    mockAuthService = {
      signupObserver: vi.fn(),
      loginObserver: vi.fn(),
      loginAdmin: vi.fn(),
    };
    controller = new AuthController(mockAuthService as AuthService);
  });

  it('validates schema and delegates signupObserver', async () => {
    const body = { username: 'valid_observer', password: 'validPassword123' };
    mockAuthService.signupObserver.mockResolvedValue({
      observerId: 'obs-1',
      token: 'jwt-token',
      username: 'valid_observer',
      role: Role.OBSERVER,
    });

    const result = await controller.signupObserver(body);
    expect(result.observerId).toBe('obs-1');
    expect(mockAuthService.signupObserver).toHaveBeenCalledWith(body);
  });

  it('throws BadRequestException on invalid observer signup data', async () => {
    // username too short (< 3 chars)
    const invalidBody = { username: 'ab', password: '123' };
    await expect(controller.signupObserver(invalidBody)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('validates schema and delegates loginObserver', async () => {
    const body = { username: 'valid_observer', password: 'validPassword123' };
    mockAuthService.loginObserver.mockResolvedValue({
      observerId: 'obs-1',
      token: 'jwt-token',
      username: 'valid_observer',
      role: Role.OBSERVER,
    });

    const result = await controller.loginObserver(body);
    expect(result.observerId).toBe('obs-1');
    expect(mockAuthService.loginObserver).toHaveBeenCalledWith(body);
  });

  it('throws BadRequestException on invalid observer login data', async () => {
    const invalidBody = { username: '', password: '' };
    await expect(controller.loginObserver(invalidBody)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('validates schema and delegates loginAdmin', async () => {
    const body = { username: 'admin', password: 'AdminPassword123!' };
    mockAuthService.loginAdmin.mockResolvedValue({
      adminId: 'admin-1',
      token: 'admin-jwt',
      username: 'admin',
      role: Role.ADMIN,
    });

    const result = await controller.loginAdmin(body);
    expect(result.adminId).toBe('admin-1');
    expect(mockAuthService.loginAdmin).toHaveBeenCalledWith(body);
  });

  it('throws BadRequestException on invalid admin login data', async () => {
    const invalidBody = { username: '', password: '' };
    await expect(controller.loginAdmin(invalidBody)).rejects.toThrow(
      BadRequestException,
    );
  });
});
