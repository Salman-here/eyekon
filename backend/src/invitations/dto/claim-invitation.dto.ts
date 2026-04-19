import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ClaimInvitationDto {
  @ApiProperty({ description: 'User wallet address' })
  @IsString()
  userAddress: string;
}
