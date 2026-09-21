import {
  Controller,
  Post,
  Body,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ObserverSignupSchema,
  AdminLoginSchema,
  ObserverSignup,
  AdminLogin,
} from '@votewatch/shared';
import {
  AuthService,
  AuthObserverResponse,
  AuthAdminResponse,
} from './auth.service';

@Controller(['api', ''])
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /api/observers/signup (and /observers/signup)
   * Registers a new anonymous observer, generates password hash & SHA-256 identity hash,
   * and returns JWT token.
   */
  @Post('observers/signup')
  @HttpCode(HttpStatus.CREATED)
  async signupObserver(@Body() body: unknown): Promise<AuthObserverResponse> {
    const parseResult = ObserverSignupSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException({
        message: 'Invalid observer registration data',
        errors: parseResult.error.flatten(),
      });
    }

    return this.authService.signupObserver(parseResult.data);
  }

  /**
   * POST /api/observers/login (and /observers/login)
   * Verifies observer credentials and returns JWT token.
   */
  @Post('observers/login')
  @HttpCode(HttpStatus.OK)
  async loginObserver(@Body() body: unknown): Promise<AuthObserverResponse> {
    const parseResult = ObserverSignupSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException({
        message: 'Invalid observer login credentials format',
        errors: parseResult.error.flatten(),
      });
    }

    return this.authService.loginObserver(parseResult.data);
  }

  /**
   * POST /api/admin/login (and /admin/login)
   * Verifies admin credentials and returns JWT token with ADMIN role.
   */
  @Post('admin/login')
  @HttpCode(HttpStatus.OK)
  async loginAdmin(@Body() body: unknown): Promise<AuthAdminResponse> {
    const parseResult = AdminLoginSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException({
        message: 'Invalid admin login credentials format',
        errors: parseResult.error.flatten(),
      });
    }

    return this.authService.loginAdmin(parseResult.data);
  }
}
