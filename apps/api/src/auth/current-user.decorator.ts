import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Role } from '@votewatch/shared';

export interface CurrentUserData {
  id: string;
  userId?: string;
  sub?: string;
  username: string;
  role: Role | string;
}

export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserData | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;
    if (!user) {
      return null;
    }
    return data ? user[data] : user;
  },
);
