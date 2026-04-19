import {
  Controller,
  Post,
  Body,
  Param,
  Get,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { VerificationService } from './verification.service';
import { SubmitKycDto } from './dto/submit-kyc.dto';
import { ReviewKycDto } from './dto/review-kyc.dto';
import { ReviewKybDto } from './dto/review-kyb.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../auth/schemas/user.schema';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';

@ApiTags('verification')
@Controller('verification')
@UseGuards(JwtAuthGuard)
export class VerificationController {
  constructor(
    private readonly verificationService: VerificationService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  // User endpoints (no admin guard)
  @Post('kyc/submit')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit KYC verification' })
  @ApiResponse({ status: 201, description: 'KYC submitted successfully' })
  @ApiResponse({ status: 400, description: 'Invalid data' })
  submitKyc(@CurrentUser() user: User, @Body() submitKycDto: SubmitKycDto) {
    return this.verificationService.submitKyc(user._id.toString(), submitKycDto);
  }

  @Post('kyc/upload/:documentType')
  @UseInterceptors(FileInterceptor('file'))
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upload KYC document' })
  @ApiResponse({ status: 201, description: 'Document uploaded successfully' })
  @ApiResponse({ status: 400, description: 'Invalid file' })
  async uploadKycDocument(
    @CurrentUser() user: User,
    @Param('documentType') documentType: 'id_front' | 'id_back' | 'selfie',
    @UploadedFile() file: Express.Multer.File,
  ) {
    const url = await this.cloudinaryService.uploadKycDocument(
      file,
      user._id.toString(),
      documentType,
    );
    return { url };
  }

  // Admin endpoints (with admin guard)
  @Get('stats')
  @UseGuards(AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get verification statistics (Admin only)' })
  getVerificationStats() {
    return this.verificationService.getVerificationStats();
  }
  @Get('kyc/pending')
  @UseGuards(AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get pending KYC submissions (Admin only)' })
  getPendingKycSubmissions(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    return this.verificationService.getPendingKycSubmissions(pageNum, limitNum);
  }

  @Post('kyc/:userId/review')
  @UseGuards(AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Review KYC submission (Admin only)' })
  reviewKyc(@Param('userId') userId: string, @Body() reviewKycDto: ReviewKycDto) {
    return this.verificationService.reviewKyc(
      userId,
      reviewKycDto.status,
      reviewKycDto.reason,
    );
  }

  @Get('kyb/pending')
  @UseGuards(AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get pending KYB submissions (Admin only)' })
  getPendingKybSubmissions(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    return this.verificationService.getPendingKybSubmissions(pageNum, limitNum);
  }

  @Post('kyb/:organizationId/review')
  @UseGuards(AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Review KYB submission (Admin only)' })
  reviewKyb(
    @Param('organizationId') organizationId: string,
    @Body() reviewKybDto: ReviewKybDto,
  ) {
    return this.verificationService.reviewKyb(
      organizationId,
      reviewKybDto.status,
      reviewKybDto.reason,
    );
  }
}
