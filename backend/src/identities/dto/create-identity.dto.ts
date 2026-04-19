import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsArray,
  ValidateNested,
  IsMongoId,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class AttributeDto {
  @ApiProperty({ description: 'Trait type name' })
  @IsString()
  @IsNotEmpty()
  trait_type: string;

  @ApiProperty({ description: 'Trait value', type: 'string' })
  @IsNotEmpty()
  value: string | number;
}

export class CreateIdentityDto {
  @ApiProperty({ description: 'Identity name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Identity description' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ description: 'Image URL (Cloudinary or IPFS)' })
  @IsString()
  @IsNotEmpty()
  imageUrl: string;

  @ApiPropertyOptional({ description: 'Organization ID (optional for personal identities)' })
  @IsOptional()
  @IsMongoId()
  organizationId?: string;

  @ApiProperty({ enum: ['standard', 'evolution'], description: 'Identity type' })
  @IsEnum(['standard', 'evolution'])
  @IsNotEmpty()
  type: 'standard' | 'evolution';

  @ApiPropertyOptional({ description: 'Timeline ID (for evolution identities)' })
  @IsOptional()
  @IsMongoId()
  timelineId?: string;

  @ApiPropertyOptional({ description: 'Chapter number (for evolution identities)' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  chapterNumber?: number;

  @ApiPropertyOptional({ description: 'Maximum supply (leave empty for unlimited)' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  maxSupply?: number;

  @ApiPropertyOptional({ description: 'Price in ETH (0 for free)', default: '0' })
  @IsOptional()
  @IsString()
  price?: string;

  @ApiPropertyOptional({ description: 'Is the identity free to claim', default: true })
  @IsOptional()
  @IsBoolean()
  isFree?: boolean;

  @ApiProperty({ enum: ['public', 'private', 'invite-only'], description: 'Visibility setting' })
  @IsEnum(['public', 'private', 'invite-only'])
  @IsNotEmpty()
  visibility: 'public' | 'private' | 'invite-only';

  @ApiPropertyOptional({ description: 'Requires previous chapter ownership', default: false })
  @IsOptional()
  @IsBoolean()
  requiresPreviousChapter?: boolean;

  @ApiPropertyOptional({ description: 'Required previous identity ID' })
  @IsOptional()
  @IsMongoId()
  requiredPreviousIdentityId?: string;

  @ApiPropertyOptional({ description: 'Holder discount percentage (0-100)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  holderDiscount?: number;

  @ApiPropertyOptional({ enum: ['ERC721', 'ERC1155'], description: 'Token standard' })
  @IsOptional()
  @IsEnum(['ERC721', 'ERC1155'])
  tokenStandard?: 'ERC721' | 'ERC1155';

  @ApiPropertyOptional({ description: 'NFT attributes', type: [AttributeDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttributeDto)
  attributes?: AttributeDto[];

  @ApiPropertyOptional({ description: 'External URL for the NFT' })
  @IsOptional()
  @IsString()
  externalUrl?: string;
}
