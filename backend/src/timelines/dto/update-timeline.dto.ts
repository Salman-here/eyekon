import { PartialType, OmitType } from '@nestjs/swagger';
import { CreateTimelineDto } from './create-timeline.dto';

export class UpdateTimelineDto extends PartialType(
  OmitType(CreateTimelineDto, ['organizationId'] as const),
) {}
