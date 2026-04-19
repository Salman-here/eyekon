import { PartialType, OmitType } from '@nestjs/swagger';
import { CreateCredentialTypeDto } from './create-credential-type.dto';

export class UpdateCredentialTypeDto extends PartialType(
  OmitType(CreateCredentialTypeDto, ['organizationId'] as const),
) {}
