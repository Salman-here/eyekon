import { IsString, IsEnum, IsMongoId } from 'class-validator';

export class AddMemberDto {
  @IsMongoId()
  userId: string;

  @IsEnum(['admin', 'member'])
  role: string;
}
