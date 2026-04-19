import { IsString, IsEmail, IsNotEmpty, MinLength, IsOptional, IsMongoId } from 'class-validator';

export class CreateContactMessageDto {
  @IsMongoId()
  @IsNotEmpty()
  organizationId: string;

  @IsString()
  @IsNotEmpty()
  senderName: string;

  @IsEmail()
  @IsNotEmpty()
  senderEmail: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'Message must be at least 10 characters long' })
  message: string;

  @IsOptional()
  @IsMongoId()
  senderUserId?: string;
}
