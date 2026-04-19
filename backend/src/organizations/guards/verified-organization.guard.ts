import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { OrganizationsService } from '../organizations.service';

@Injectable()
export class VerifiedOrganizationGuard implements CanActivate {
  constructor(private organizationsService: OrganizationsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const organizationId =
      request.body.organizationId ||
      request.params.organizationId ||
      request.query.organizationId;

    if (!organizationId) {
      throw new ForbiddenException('Organization ID is required');
    }

    const isVerified = await this.organizationsService.isVerified(
      organizationId,
    );

    if (!isVerified) {
      throw new ForbiddenException(
        'Organization must be verified to perform this action. Please complete KYB verification.',
      );
    }

    return true;
  }
}
