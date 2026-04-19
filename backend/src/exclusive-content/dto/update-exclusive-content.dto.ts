import { PartialType } from '@nestjs/swagger';
import { CreateExclusiveContentDto } from './create-exclusive-content.dto';

export class UpdateExclusiveContentDto extends PartialType(
  CreateExclusiveContentDto,
) {}
