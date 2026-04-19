import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class VerifyAccessDto {
  @ApiProperty({ description: 'User wallet address' })
  @IsString()
  userAddress: string;
}
