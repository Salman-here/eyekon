import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Query,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { AddWalletDto } from './dto/add-wallet.dto';
import { RemoveWalletDto } from './dto/remove-wallet.dto';
import { SetPrimaryWalletDto } from './dto/set-primary-wallet.dto';
import { KycSubmissionDto } from './dto/kyc-submission.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../auth/schemas/user.schema';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  findAll(@Query('page') page?: string, @Query('limit') limit?: string) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    return this.usersService.findAll(pageNum, limitNum);
  }

  @Get('search')
  @UseGuards(JwtAuthGuard)
  searchUsers(
    @Query('q') query?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 10;
    return this.usersService.searchUsers(query || '', pageNum, limitNum);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  findOne(@Param('id') id: string, @CurrentUser() user: User) {
    // Users can only view their own profile
    if (user._id.toString() !== id) {
      throw new UnauthorizedException(
        'You can only view your own profile',
      );
    }
    return this.usersService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
    @CurrentUser() user: User,
  ) {
    // Users can only update their own profile
    if (user._id.toString() !== id) {
      throw new UnauthorizedException(
        'You can only update your own profile',
      );
    }
    return this.usersService.update(id, updateUserDto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @CurrentUser() user: User) {
    // Users can only delete their own account
    if (user._id.toString() !== id) {
      throw new UnauthorizedException(
        'You can only delete your own account',
      );
    }
    return this.usersService.remove(id);
  }

  @Post(':id/avatar')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('file'))
  uploadAvatar(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
  ) {
    // Users can only upload their own avatar
    if (user._id.toString() !== id) {
      throw new UnauthorizedException(
        'You can only upload your own avatar',
      );
    }
    return this.usersService.uploadAvatar(id, file);
  }

  @Post(':id/wallets')
  @UseGuards(JwtAuthGuard)
  addWallet(
    @Param('id') id: string,
    @Body() addWalletDto: AddWalletDto,
    @CurrentUser() user: User,
  ) {
    // Users can only add wallets to their own account
    if (user._id.toString() !== id) {
      throw new UnauthorizedException(
        'You can only add wallets to your own account',
      );
    }
    return this.usersService.addWallet(id, addWalletDto);
  }

  @Delete(':id/wallets')
  @UseGuards(JwtAuthGuard)
  removeWallet(
    @Param('id') id: string,
    @Body() removeWalletDto: RemoveWalletDto,
    @CurrentUser() user: User,
  ) {
    // Users can only remove wallets from their own account
    if (user._id.toString() !== id) {
      throw new UnauthorizedException(
        'You can only remove wallets from your own account',
      );
    }
    return this.usersService.removeWallet(id, removeWalletDto.walletAddress);
  }

  @Patch(':id/wallets/primary')
  @UseGuards(JwtAuthGuard)
  setPrimaryWallet(
    @Param('id') id: string,
    @Body() setPrimaryWalletDto: SetPrimaryWalletDto,
    @CurrentUser() user: User,
  ) {
    // Users can only set primary wallet for their own account
    if (user._id.toString() !== id) {
      throw new UnauthorizedException(
        'You can only set primary wallet for your own account',
      );
    }
    return this.usersService.setPrimaryWallet(
      id,
      setPrimaryWalletDto.walletAddress,
    );
  }

  @Get(':id/kyc-status')
  @UseGuards(JwtAuthGuard)
  getKycStatus(@Param('id') id: string, @CurrentUser() user: User) {
    // Users can only view their own KYC status
    if (user._id.toString() !== id) {
      throw new UnauthorizedException(
        'You can only view your own KYC status',
      );
    }
    return this.usersService.getKycStatus(id);
  }

  @Get(':id/wallets/:walletAddress')
  @UseGuards(JwtAuthGuard)
  getUserWallet(
    @Param('id') id: string,
    @Param('walletAddress') walletAddress: string,
    @CurrentUser() user: User,
  ) {
    // Users can only view their own wallets
    if (user._id.toString() !== id) {
      throw new UnauthorizedException(
        'You can only view your own wallets',
      );
    }
    return this.usersService.getUserWallet(id, walletAddress);
  }
}
