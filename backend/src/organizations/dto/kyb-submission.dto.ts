import { IsString, IsObject, IsOptional } from 'class-validator';

export class KybSubmissionDto {
  @IsObject()
  businessInfo: {
    legalName: string;
    registrationNumber: string;
    taxId: string;
    businessAddress: string;
    country: string;
    phoneNumber: string;
    website?: string;
  };

  @IsString()
  businessType: string; // 'corporation' | 'llc' | 'partnership' | 'sole_proprietorship'

  @IsOptional()
  @IsString()
  registrationDocumentUrl?: string;

  @IsOptional()
  @IsString()
  taxDocumentUrl?: string;

  @IsOptional()
  @IsString()
  proofOfAddressUrl?: string;

  @IsOptional()
  @IsString()
  representativeIdUrl?: string;

  @IsObject()
  authorizedRepresentative: {
    fullName: string;
    position: string;
    email: string;
    phoneNumber: string;
  };
}
