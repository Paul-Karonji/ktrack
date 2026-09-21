import { SetMetadata } from '@nestjs/common';
import { Role } from '@votewatch/shared';

export const ROLES_KEY = 'roles';

/**
 * Decorator to specify required roles for an endpoint or controller.
 * Can accept Role enum values or strings.
 */
export const Roles = (...roles: (Role | `${Role}` | string)[]) =>
  SetMetadata(ROLES_KEY, roles);
