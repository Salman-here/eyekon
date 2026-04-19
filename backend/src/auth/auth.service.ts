import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { ethers } from 'ethers';
import { User, UserDocument } from './schemas/user.schema';
import { RefreshToken, RefreshTokenDocument } from './schemas/refresh-token.schema';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { WalletConnectDto } from './dto/wallet-connect.dto';
import { WalletVerifyDto } from './dto/wallet-verify.dto';
import { EmailService } from '../email/email.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly SALT_ROUNDS = 10;
  private readonly nonceCache = new Map<string, { nonce: string; timestamp: number }>();
  private readonly NONCE_EXPIRY = 5 * 60 * 1000; // 5 minutes
  private readonly ACCESS_TOKEN_EXPIRY = '7d'; // 7 days
  private readonly REFRESH_TOKEN_EXPIRY_DAYS = 30; // 30 days

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(RefreshToken.name) private refreshTokenModel: Model<RefreshTokenDocument>,
    private jwtService: JwtService,
    private configService: ConfigService,
    private emailService: EmailService,
  ) {
    // Clean up expired nonces every minute
    setInterval(() => this.cleanupExpiredNonces(), 60 * 1000);
    // Clean up expired refresh tokens every hour
    setInterval(() => this.cleanupExpiredRefreshTokens(), 60 * 60 * 1000);
  }

  /**
   * Register a new user with email and password
   */
  async register(registerDto: RegisterDto, deviceInfo?: { ipAddress?: string; userAgent?: string }) {
    const { email, password, name } = registerDto;

    // Check if user already exists
    const existingUser = await this.userModel.findOne({ email });
    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password with bcrypt (10 salt rounds as per requirements)
    const passwordHash = await bcrypt.hash(password, this.SALT_ROUNDS);

    // Create new user
    const user = new this.userModel({
      email,
      passwordHash,
      name,
    });

    await user.save();

    // Generate tokens
    const accessToken = this.generateAccessToken(user);
    const refreshToken = await this.generateRefreshToken(user, deviceInfo);

    // Send welcome email
    try {
      await this.emailService.sendWelcomeEmail({
        to: user.email,
        userName: user.name || 'User',
      });
      this.logger.log(`Welcome email sent to ${user.email}`);
    } catch (error) {
      this.logger.error(`Failed to send welcome email: ${error.message}`);
      // Don't fail registration if email fails
    }

    return {
      user: user.toJSON(),
      accessToken,
      refreshToken,
    };
  }

  /**
   * Login with email and password
   */
  async login(loginDto: LoginDto, deviceInfo?: { ipAddress?: string; userAgent?: string }) {
    const { email, password } = loginDto;

    // Find user by email
    const user = await this.userModel.findOne({ email });
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Verify password
    if (!user.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Generate tokens
    const accessToken = this.generateAccessToken(user);
    const refreshToken = await this.generateRefreshToken(user, deviceInfo);

    return {
      user: user.toJSON(),
      accessToken,
      refreshToken,
    };
  }

  /**
   * Generate message for wallet signature (Step 1 of wallet auth)
   */
  async generateWalletMessage(walletAddress: string) {
    // Generate a random nonce
    const nonce = Math.random().toString(36).substring(2, 15) + 
                  Math.random().toString(36).substring(2, 15);
    
    // Create message to sign
    const message = `Welcome to EYEKON!\n\nSign this message to authenticate your wallet.\n\nWallet: ${walletAddress}\nNonce: ${nonce}\n\nThis request will not trigger a blockchain transaction or cost any gas fees.`;
    
    // Store nonce with timestamp
    this.nonceCache.set(walletAddress.toLowerCase(), {
      nonce,
      timestamp: Date.now(),
    });
    
    return { message };
  }

  /**
   * Verify wallet signature and authenticate (Step 2 of wallet auth)
   */
  async verifyAndAuthenticateWallet(
    walletVerifyDto: WalletVerifyDto,
    deviceInfo?: { ipAddress?: string; userAgent?: string },
  ) {
    const { walletAddress, signature, message } = walletVerifyDto;

    // Verify nonce is valid and not expired
    const cachedData = this.nonceCache.get(walletAddress.toLowerCase());
    if (!cachedData) {
      throw new UnauthorizedException('Nonce not found or expired. Please request a new message.');
    }

    // Check if nonce is expired
    if (Date.now() - cachedData.timestamp > this.NONCE_EXPIRY) {
      this.nonceCache.delete(walletAddress.toLowerCase());
      throw new UnauthorizedException('Nonce expired. Please request a new message.');
    }

    // Verify nonce is in the message
    if (!message.includes(cachedData.nonce)) {
      throw new UnauthorizedException('Invalid nonce in message.');
    }

    // Verify wallet signature
    const isValid = await this.verifyWalletSignature(
      message,
      signature,
      walletAddress,
    );

    if (!isValid) {
      throw new UnauthorizedException('Invalid wallet signature');
    }

    // Delete used nonce (prevent replay attacks)
    this.nonceCache.delete(walletAddress.toLowerCase());

    // Find or create user with this wallet
    let user = await this.userModel.findOne({
      walletAddresses: {
        $elemMatch: {
          address: walletAddress.toLowerCase(),
        },
      },
    });

    if (!user) {
      // Create new user with wallet
      user = new this.userModel({
        email: `${walletAddress.toLowerCase()}@wallet.eyekon.io`,
        passwordHash: await bcrypt.hash(
          Math.random().toString(36),
          this.SALT_ROUNDS,
        ),
        name: `User ${walletAddress.substring(0, 6)}...${walletAddress.substring(38)}`,
        walletAddresses: [
          {
            address: walletAddress.toLowerCase(),
            isPrimary: true,
            addedAt: new Date(),
          },
        ],
        primaryWalletAddress: walletAddress.toLowerCase(),
      });
      await user.save();
    }

    // Generate tokens
    const accessToken = this.generateAccessToken(user);
    const refreshToken = await this.generateRefreshToken(user, deviceInfo);

    return {
      user: user.toJSON(),
      accessToken,
      refreshToken,
    };
  }

  /**
   * Clean up expired nonces
   */
  private cleanupExpiredNonces() {
    const now = Date.now();
    for (const [address, data] of this.nonceCache.entries()) {
      if (now - data.timestamp > this.NONCE_EXPIRY) {
        this.nonceCache.delete(address);
      }
    }
  }

  /**
   * Link wallet to existing authenticated user
   */
  async linkWalletToUser(
    userId: string,
    walletAddress: string,
    signature: string,
    message: string,
  ) {
    // Verify nonce is valid and not expired
    const cachedData = this.nonceCache.get(walletAddress.toLowerCase());
    if (!cachedData) {
      throw new UnauthorizedException('Nonce not found or expired. Please request a new message.');
    }

    // Check if nonce is expired
    if (Date.now() - cachedData.timestamp > this.NONCE_EXPIRY) {
      this.nonceCache.delete(walletAddress.toLowerCase());
      throw new UnauthorizedException('Nonce expired. Please request a new message.');
    }

    // Verify nonce is in the message
    if (!message.includes(cachedData.nonce)) {
      throw new UnauthorizedException('Invalid nonce in message.');
    }

    // Verify wallet signature
    const isValid = await this.verifyWalletSignature(
      message,
      signature,
      walletAddress,
    );

    if (!isValid) {
      throw new UnauthorizedException('Invalid wallet signature');
    }

    // Delete used nonce (prevent replay attacks)
    this.nonceCache.delete(walletAddress.toLowerCase());

    // Check if wallet is already linked to another user
    const existingUser = await this.userModel.findOne({
      walletAddresses: {
        $elemMatch: {
          address: walletAddress.toLowerCase(),
        },
      },
    });

    if (existingUser && existingUser._id.toString() !== userId) {
      throw new ConflictException('This wallet is already linked to another account');
    }

    // Get the current user
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Check if wallet is already linked to this user
    const alreadyLinked = user.walletAddresses?.some(
      (w: any) => w.address.toLowerCase() === walletAddress.toLowerCase()
    );

    if (alreadyLinked) {
      // Already linked, just return success
      return {
        user: user.toJSON(),
        message: 'Wallet already linked to your account',
      };
    }

    // Add wallet to user's walletAddresses
    if (!user.walletAddresses) {
      user.walletAddresses = [];
    }

    // First wallet is permanent and cannot be unlinked (security feature)
    const isFirstWallet = user.walletAddresses.length === 0;

    user.walletAddresses.push({
      address: walletAddress.toLowerCase(),
      isPrimary: isFirstWallet, // First wallet is primary and permanent
      addedAt: new Date(),
    } as any);

    await user.save();

    return {
      user: user.toJSON(),
      message: 'Wallet linked successfully',
    };
  }

  /**
   * Unlink wallet from user account
   */
  async unlinkWalletFromUser(userId: string, walletAddress: string) {
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Check if wallet exists in user's wallets
    const walletIndex = user.walletAddresses?.findIndex(
      (w: any) => w.address?.toLowerCase() === walletAddress.toLowerCase()
    );

    if (walletIndex === -1 || walletIndex === undefined) {
      throw new BadRequestException('Wallet not linked to your account');
    }

    const wallet = user.walletAddresses[walletIndex];

    // SECURITY: Prevent unlinking the first/primary wallet (permanent binding)
    if (wallet.isPrimary || walletIndex === 0) {
      throw new BadRequestException(
        'Cannot unlink your primary wallet. This wallet is permanently bound to your account for security reasons. ' +
        'If you need to change your primary wallet, please contact support.'
      );
    }

    // Only allow unlinking secondary wallets
    user.walletAddresses = user.walletAddresses.filter(
      (w: any) => w.address?.toLowerCase() !== walletAddress.toLowerCase()
    );

    await user.save();

    return {
      user: user.toJSON(),
      message: 'Secondary wallet unlinked successfully',
    };
  }

  /**
   * Connect wallet to user account (deprecated - use verifyAndAuthenticateWallet)
   */
  async walletConnect(walletConnectDto: WalletConnectDto) {
    const { walletAddress, signature, message } = walletConnectDto;

    // Verify wallet signature
    const isValid = await this.verifyWalletSignature(
      message,
      signature,
      walletAddress,
    );

    if (!isValid) {
      throw new UnauthorizedException('Invalid wallet signature');
    }

    // Find or create user with this wallet
    let user = await this.userModel.findOne({
      'walletAddresses.address': walletAddress.toLowerCase(),
    });

    if (!user) {
      // Create new user with wallet
      user = new this.userModel({
        email: `${walletAddress.toLowerCase()}@wallet.eyekon`,
        passwordHash: await bcrypt.hash(
          Math.random().toString(36),
          this.SALT_ROUNDS,
        ),
        name: `User ${walletAddress.substring(0, 6)}`,
        walletAddresses: [
          {
            address: walletAddress.toLowerCase(),
            isPrimary: true,
            addedAt: new Date(),
          },
        ],
      });
      await user.save();
    }

    // Generate JWT token
    const accessToken = this.generateToken(user);

    return {
      user: user.toJSON(),
      accessToken,
    };
  }

  /**
   * Verify wallet signature
   */
  async verifyWalletSignature(
    message: string,
    signature: string,
    expectedAddress: string,
  ): Promise<boolean> {
    try {
      // Recover address from signature
      const recoveredAddress = ethers.verifyMessage(message, signature);

      this.logger.log('Signature verification:');
      this.logger.log(`  Expected address: ${expectedAddress}`);
      this.logger.log(`  Recovered address: ${recoveredAddress}`);
      this.logger.log(`  Match: ${recoveredAddress.toLowerCase() === expectedAddress.toLowerCase()}`);

      // Compare addresses (case-insensitive)
      return (
        recoveredAddress.toLowerCase() === expectedAddress.toLowerCase()
      );
    } catch (error) {
      this.logger.error('Signature verification error:', error);
      return false;
    }
  }

  /**
   * Verify wallet signature endpoint (deprecated - use verifyAndAuthenticateWallet)
   */
  async walletVerify(walletVerifyDto: WalletVerifyDto) {
    const { walletAddress, signature, message } = walletVerifyDto;

    const isValid = await this.verifyWalletSignature(
      message,
      signature,
      walletAddress,
    );

    return { isValid };
  }

  /**
   * Add wallet address to existing user
   */
  async addWalletAddress(
    userId: string,
    walletAddress: string,
    signature: string,
    message: string,
  ) {
    // Verify signature
    const isValid = await this.verifyWalletSignature(
      message,
      signature,
      walletAddress,
    );

    if (!isValid) {
      throw new UnauthorizedException('Invalid wallet signature');
    }

    // Check if wallet is already connected to another user
    const existingUser = await this.userModel.findOne({
      'walletAddresses.address': walletAddress.toLowerCase(),
    });

    if (existingUser && existingUser._id.toString() !== userId) {
      throw new ConflictException(
        'Wallet address is already connected to another account',
      );
    }

    // Add wallet to user
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new BadRequestException('User not found');
    }

    // Check if wallet already exists for this user
    const walletExists = user.walletAddresses.some(
      (w) => w.address === walletAddress.toLowerCase(),
    );

    if (!walletExists) {
      user.walletAddresses.push({
        address: walletAddress.toLowerCase(),
        isPrimary: user.walletAddresses.length === 0,
        addedAt: new Date(),
      });
      await user.save();
    }

    return user.toJSON();
  }

  /**
   * Get current user by ID
   */
  async getCurrentUser(userId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return user.toJSON();
  }

  /**
   * Validate user by ID (used by JWT strategy)
   */
  async validateUser(userId: string): Promise<UserDocument> {
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return user;
  }

  /**
   * Generate JWT token
   */
  private generateToken(user: UserDocument): string {
    const payload = {
      sub: user._id.toString(),
      email: user.email,
    };
    return this.jwtService.sign(payload);
  }

  /**
   * Generate access token (JWT)
   */
  private generateAccessToken(user: UserDocument): string {
    const payload = {
      sub: user._id.toString(),
      email: user.email,
      type: 'access',
    };
    return this.jwtService.sign(payload, {
      expiresIn: this.ACCESS_TOKEN_EXPIRY,
    });
  }

  /**
   * Generate refresh token and store in database
   */
  private async generateRefreshToken(
    user: UserDocument,
    deviceInfo?: { ipAddress?: string; userAgent?: string },
  ): Promise<string> {
    try {
      // Generate a secure random token
      const token = crypto.randomBytes(64).toString('hex');

      // Calculate expiration date
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + this.REFRESH_TOKEN_EXPIRY_DAYS);

      this.logger.log(`Creating refresh token for user ${user._id}, expires: ${expiresAt}`);

      // Store refresh token in database
      const refreshToken = new this.refreshTokenModel({
        userId: user._id,
        token,
        expiresAt,
        deviceInfo: deviceInfo?.userAgent || null,
        ipAddress: deviceInfo?.ipAddress || null,
        userAgent: deviceInfo?.userAgent || null,
        lastUsedAt: new Date(),
      });

      const saved = await refreshToken.save();
      
      this.logger.log(`Saved refresh token with ID: ${saved._id}`);

      // Verify it was saved
      const verify = await this.refreshTokenModel.findById(saved._id);
      if (verify) {
        this.logger.log(`Verified refresh token ${saved._id} exists in database`);
      } else {
        this.logger.error(`Failed to verify refresh token ${saved._id} in database!`);
      }

      this.logger.log(`Generated refresh token for user ${user._id}`);

      return token;
    } catch (error) {
      this.logger.error(`Error generating refresh token: ${error.message}`, error.stack);
      throw error;
    }
  }

  /**
   * Refresh access token using refresh token
   */
  async refreshAccessToken(
    refreshTokenString: string,
    deviceInfo?: { ipAddress?: string; userAgent?: string },
  ) {
    // Find refresh token in database
    const refreshToken = await this.refreshTokenModel.findOne({
      token: refreshTokenString,
    });

    if (!refreshToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Check if token is revoked
    if (refreshToken.isRevoked) {
      this.logger.warn(`Attempted to use revoked refresh token: ${refreshToken._id}`);
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    // Check if token is expired
    if (refreshToken.expiresAt < new Date()) {
      this.logger.warn(`Attempted to use expired refresh token: ${refreshToken._id}`);
      throw new UnauthorizedException('Refresh token has expired');
    }

    // Get user
    const user = await this.userModel.findById(refreshToken.userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Update last used timestamp
    refreshToken.lastUsedAt = new Date();
    await refreshToken.save();

    // Generate new access token
    const accessToken = this.generateAccessToken(user);

    // Optionally rotate refresh token (generate new one and revoke old one)
    // This is a security best practice
    const shouldRotate = this.configService.get('ROTATE_REFRESH_TOKENS', 'true') === 'true';
    let newRefreshToken: string | undefined;

    if (shouldRotate) {
      // Revoke old refresh token
      refreshToken.isRevoked = true;
      refreshToken.revokedAt = new Date();
      refreshToken.revokedReason = 'Rotated';
      await refreshToken.save();

      // Generate new refresh token
      newRefreshToken = await this.generateRefreshToken(user, deviceInfo);

      this.logger.log(`Rotated refresh token for user ${user._id}`);
    }

    return {
      user: user.toJSON(),
      accessToken,
      refreshToken: newRefreshToken || refreshTokenString,
    };
  }

  /**
   * Logout user by revoking refresh token
   */
  async logout(userId: string, refreshTokenString?: string) {
    const userObjectId = new Types.ObjectId(userId);
    
    if (refreshTokenString) {
      // Revoke specific refresh token
      const refreshToken = await this.refreshTokenModel.findOne({
        token: refreshTokenString,
        userId: userObjectId,
      });

      if (refreshToken && !refreshToken.isRevoked) {
        refreshToken.isRevoked = true;
        refreshToken.revokedAt = new Date();
        refreshToken.revokedReason = 'User logout';
        await refreshToken.save();

        this.logger.log(`Revoked refresh token for user ${userId}`);
      }
    } else {
      // Revoke all refresh tokens for user
      await this.revokeAllUserTokens(userId, 'User logout');
    }

    return { message: 'Logged out successfully' };
  }

  /**
   * Revoke all refresh tokens for a user
   */
  async revokeAllUserTokens(userId: string, reason: string = 'Admin action') {
    const userObjectId = new Types.ObjectId(userId);
    
    const result = await this.refreshTokenModel.updateMany(
      {
        userId: userObjectId,
        isRevoked: false,
      },
      {
        $set: {
          isRevoked: true,
          revokedAt: new Date(),
          revokedReason: reason,
        },
      },
    );

    this.logger.log(`Revoked ${result.modifiedCount} refresh tokens for user ${userId}. Reason: ${reason}`);

    return result.modifiedCount;
  }

  /**
   * Get all active sessions for a user
   */
  async getUserSessions(userId: string) {
    this.logger.log(`Getting sessions for user: ${userId}`);
    
    // Convert string to ObjectId for query
    const userObjectId = new Types.ObjectId(userId);
    
    // Debug: Check all tokens for this user
    const allTokens = await this.refreshTokenModel
      .find({ userId: userObjectId })
      .select('_id isRevoked expiresAt')
      .lean();
    
    this.logger.log(`Total tokens for user: ${allTokens.length}`);
    allTokens.forEach((t: any) => {
      this.logger.log(`Token ${t._id}: revoked=${t.isRevoked}, expires=${t.expiresAt}, now=${new Date()}, expired=${t.expiresAt < new Date()}`);
    });
    
    const sessions = await this.refreshTokenModel
      .find({
        userId: userObjectId,
        isRevoked: false,
        expiresAt: { $gt: new Date() },
      })
      .select('_id deviceInfo ipAddress userAgent lastUsedAt expiresAt createdAt')
      .sort({ lastUsedAt: -1 })
      .lean();

    this.logger.log(`Found ${sessions.length} active sessions for user ${userId}`);

    return sessions.map((session: any) => ({
      id: session._id,
      deviceInfo: session.deviceInfo,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      lastUsedAt: session.lastUsedAt,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
    }));
  }

  /**
   * Revoke a specific session
   */
  async revokeSession(userId: string, sessionId: string) {
    const userObjectId = new Types.ObjectId(userId);
    const sessionObjectId = new Types.ObjectId(sessionId);
    
    const refreshToken = await this.refreshTokenModel.findOne({
      _id: sessionObjectId,
      userId: userObjectId,
    });

    if (!refreshToken) {
      throw new BadRequestException('Session not found');
    }

    if (refreshToken.isRevoked) {
      throw new BadRequestException('Session already revoked');
    }

    refreshToken.isRevoked = true;
    refreshToken.revokedAt = new Date();
    refreshToken.revokedReason = 'User revoked session';
    await refreshToken.save();

    this.logger.log(`User ${userId} revoked session ${sessionId}`);

    return { message: 'Session revoked successfully' };
  }

  /**
   * Clean up expired refresh tokens
   */
  private async cleanupExpiredRefreshTokens() {
    const result = await this.refreshTokenModel.deleteMany({
      expiresAt: { $lt: new Date() },
    });

    if (result.deletedCount > 0) {
      this.logger.log(`Cleaned up ${result.deletedCount} expired refresh tokens`);
    }
  }
}
