import { PartialType, OmitType } from '@nestjs/swagger';
import { CreateIdentityDto } from './create-identity.dto';

export class UpdateIdentityDto extends PartialType(
  OmitType(CreateIdentityDto, ['organizationId', 'type'] as const),
) {}
