import {
  Controller,
  Post,
  Body,
  Get,
  Delete,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { WalletConnectDto } from './dto/wallet-connect.dto';
import { WalletVerifyDto } from './dto/wallet-verify.dto';
import { RefreshTokenDto, LogoutDto, RevokeAllTokensDto } from './dto/refresh-token.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { UserDocument } from './schemas/user.schema';

@ApiTags('Authentication')
@Controller('auth')
@Throttle({ default: { limit: 100, ttl: 60000 } }) // 100 requests per 60 seconds
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new user with email and password' })
  @ApiResponse({ status: 201, description: 'User successfully registered' })
  @ApiResponse({ status: 409, description: 'User already exists' })
  async register(@Body() registerDto: RegisterDto, @Req() req: Request) {
    const deviceInfo = {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    };
    return this.authService.register(registerDto, deviceInfo);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiResponse({ status: 200, description: 'Successfully logged in' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(@Body() loginDto: LoginDto, @Req() req: Request) {
    const deviceInfo = {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    };
    return this.authService.login(loginDto, deviceInfo);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token using refresh token' })
  @ApiResponse({ status: 200, description: 'New access token generated' })
  @ApiResponse({ status: 401, description: 'Invalid or expired refresh token' })
  async refreshToken(@Body() refreshTokenDto: RefreshTokenDto, @Req() req: Request) {
    const deviceInfo = {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    };
    return this.authService.refreshAccessToken(refreshTokenDto.refreshToken, deviceInfo);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout user and revoke refresh token(s)' })
  @ApiResponse({ status: 200, description: 'Successfully logged out' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async logout(@CurrentUser() user: UserDocument, @Body() logoutDto: LogoutDto) {
    await this.authService.logout(user._id.toString(), logoutDto.refreshToken);
    return { message: 'Successfully logged out' };
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all active sessions for current user' })
  @ApiResponse({ status: 200, description: 'Active sessions retrieved' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getSessions(@CurrentUser() user: UserDocument) {
    return this.authService.getUserSessions(user._id.toString());
  }

  @Delete('sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke a specific session' })
  @ApiResponse({ status: 200, description: 'Session revoked' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  async revokeSession(
    @CurrentUser() user: UserDocument,
    @Param('sessionId') sessionId: string,
  ) {
    await this.authService.revokeSession(user._id.toString(), sessionId);
    return { message: 'Session revoked successfully' };
  }

  @Post('revoke-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all refresh tokens for current user' })
  @ApiResponse({ status: 200, description: 'All tokens revoked' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async revokeAllTokens(
    @CurrentUser() user: UserDocument,
    @Body() revokeAllDto: RevokeAllTokensDto,
  ) {
    const count = await this.authService.revokeAllUserTokens(
      user._id.toString(),
      revokeAllDto.reason || 'User requested',
    );
    return { message: 'All tokens revoked successfully', count };
  }

  @Public()
  @Post('wallet/connect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request message to sign for wallet authentication' })
  @ApiResponse({ status: 200, description: 'Message generated for signing' })
  async walletConnect(@Body() walletConnectDto: { walletAddress: string }) {
    return this.authService.generateWalletMessage(walletConnectDto.walletAddress);
  }

  @Public()
  @Post('wallet/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify wallet signature and authenticate' })
  @ApiResponse({ status: 200, description: 'Wallet successfully authenticated' })
  @ApiResponse({ status: 401, description: 'Invalid wallet signature' })
  async walletVerify(@Body() walletVerifyDto: WalletVerifyDto, @Req() req: Request) {
    const deviceInfo = {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    };
    return this.authService.verifyAndAuthenticateWallet(walletVerifyDto, deviceInfo);
  }

  @Post('wallet/link')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Link wallet to existing authenticated user' })
  @ApiResponse({ status: 200, description: 'Wallet successfully linked' })
  @ApiResponse({ status: 401, description: 'Invalid wallet signature or unauthorized' })
  @ApiResponse({ status: 409, description: 'Wallet already linked to another account' })
  async linkWallet(@Body() linkWalletDto: WalletVerifyDto, @CurrentUser() user: UserDocument) {
    return this.authService.linkWalletToUser(
      user._id.toString(),
      linkWalletDto.walletAddress,
      linkWalletDto.signature,
      linkWalletDto.message,
    );
  }

  @Delete('wallet/unlink/:walletAddress')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unlink wallet from authenticated user account' })
  @ApiResponse({ status: 200, description: 'Wallet successfully unlinked' })
  @ApiResponse({ status: 400, description: 'Wallet not linked to account' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async unlinkWallet(@Param('walletAddress') walletAddress: string, @CurrentUser() user: UserDocument) {
    return this.authService.unlinkWalletFromUser(user._id.toString(), walletAddress);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({ status: 200, description: 'User profile retrieved' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getCurrentUser(@CurrentUser() user: UserDocument) {
    return this.authService.getCurrentUser(user._id.toString());
  }
}
