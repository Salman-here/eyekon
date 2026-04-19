import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // For public endpoints, try to authenticate if token is present
    // but don't fail if authentication fails
    if (isPublic) {
      try {
        await super.canActivate(context);
      } catch (error) {
        // Ignore authentication errors for public endpoints
        // This allows the endpoint to work without authentication
        // but still populates request.user if a valid token is present
      }
      return true;
    }

    // For protected endpoints, require authentication
    return super.canActivate(context) as Promise<boolean>;
  }
}
