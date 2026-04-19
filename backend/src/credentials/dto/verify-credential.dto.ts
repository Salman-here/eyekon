import { IsString, IsOptional, IsMongoId } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class VerifyCredentialDto {
  @ApiPropertyOptional({ description: 'Credential ID' })
  @IsOptional()
  @IsMongoId()
  credentialId?: string;

  @ApiPropertyOptional({ description: 'Attestation hash from blockchain' })
  @IsOptional()
  @IsString()
  attestationHash?: string;
}
