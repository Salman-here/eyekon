import {
  IsString,
  IsNotEmpty,
  IsArray,
  ValidateNested,
  IsMongoId,
  IsEthereumAddress,
  IsOptional,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class AttributeValueDto {
  @ApiProperty({ description: 'Attribute name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Attribute value', type: 'string' })
  @IsNotEmpty()
  value: any;
}

export class IssueCredentialDto {
  @ApiProperty({ description: 'Credential type ID' })
  @IsMongoId()
  @IsNotEmpty()
  credentialTypeId: string;

  @ApiProperty({ description: 'Recipient wallet address' })
  @IsEthereumAddress()
  @IsNotEmpty()
  recipientAddress: string;

  @ApiProperty({
    description: 'Credential attributes',
    type: [AttributeValueDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttributeValueDto)
  attributes: AttributeValueDto[];

  @ApiPropertyOptional({ description: 'Custom expiry date (ISO 8601)' })
  @IsOptional()
  @IsString()
  expiresAt?: string;

  @ApiPropertyOptional({ description: 'Blockchain transaction hash (if already issued on blockchain)' })
  @IsOptional()
  @IsString()
  transactionHash?: string;

  @ApiPropertyOptional({ description: 'Block number (if already issued on blockchain)' })
  @IsOptional()
  blockNumber?: number;
}
