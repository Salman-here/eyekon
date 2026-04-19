import { IsString, IsNotEmpty, IsEnum, IsOptional, IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SubmitKycDto {
  @ApiProperty({ description: 'Full legal name' })
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty({ description: 'Date of birth (YYYY-MM-DD)' })
  @IsDateString()
  @IsNotEmpty()
  dateOfBirth: string;

  @ApiProperty({ description: 'Country of residence' })
  @IsString()
  @IsNotEmpty()
  country: string;

  @ApiProperty({ description: 'Full address' })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiProperty({ description: 'Type of ID document', enum: ['passport', 'drivers_license', 'national_id'] })
  @IsEnum(['passport', 'drivers_license', 'national_id'])
  @IsNotEmpty()
  idType: 'passport' | 'drivers_license' | 'national_id';

  @ApiProperty({ description: 'Front image of ID (base64 or URL)', required: false })
  @IsString()
  @IsOptional()
  idFrontImage?: string;

  @ApiProperty({ description: 'Back image of ID (base64 or URL)', required: false })
  @IsString()
  @IsOptional()
  idBackImage?: string;

  @ApiProperty({ description: 'Selfie image (base64 or URL)', required: false })
  @IsString()
  @IsOptional()
  selfieImage?: string;
}
