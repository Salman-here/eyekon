import { IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RevokeCredentialDto {
  @ApiProperty({ description: 'Reason for revocation' })
  @IsString()
  @IsNotEmpty()
  reason: string;
}
