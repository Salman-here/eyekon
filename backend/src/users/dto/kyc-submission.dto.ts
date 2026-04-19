import { IsString, IsObject, IsOptional } from 'class-validator';

export class KycSubmissionDto {
  @IsObject()
  personalInfo: {
    fullName: string;
    dateOfBirth: string;
    nationality: string;
    address: string;
    phoneNumber: string;
  };

  @IsString()
  documentType: string; // 'passport' | 'drivers_license' | 'national_id'

  @IsString()
  documentNumber: string;

  @IsOptional()
  @IsString()
  documentFrontUrl?: string;

  @IsOptional()
  @IsString()
  documentBackUrl?: string;

  @IsOptional()
  @IsString()
  selfieUrl?: string;
}
