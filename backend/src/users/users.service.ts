import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { User, UserDocument } from '../auth/schemas/user.schema';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { AddWalletDto } from './dto/add-wallet.dto';
import { KycSubmissionDto } from './dto/kyc-submission.dto';
import { Web3Service } from '../web3/web3.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { CacheService } from '../common/cache/cache.service';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private web3Service: Web3Service,
    private cloudinaryService: CloudinaryService,
    private cacheService: CacheService,
  ) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    // Check if user already exists
    const existingUser = await this.userModel.findOne({
      email: createUserDto.email,
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(createUserDto.password, 10);

    const user = new this.userModel({
      ...createUserDto,
      passwordHash,
    });

    return user.save();
  }

  async findAll(page: number = 1, limit: number = 20): Promise<{
    users: User[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const [users, total] = await Promise.all([
      this.userModel.find().skip(skip).limit(limit).exec(),
      this.userModel.countDocuments(),
    ]);

    return {
      users,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string): Promise<User> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid user ID');
    }

    // Use cache-aside pattern
    const cacheKey = `user:${id}`;
    return await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const user = await this.userModel.findById(id).exec();

        if (!user) {
          throw new NotFoundException('User not found');
        }

        return user;
      },
      600, // 10 minutes TTL
    );
  }

  async findByEmail(email: string): Promise<User | null> {
    // Use cache-aside pattern
    const cacheKey = `user:email:${email.toLowerCase()}`;
    return await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        return this.userModel.findOne({ email }).exec();
      },
      600, // 10 minutes TTL
    );
  }

  /**
   * Search users by email or name
   */
  async searchUsers(
    query: string,
    page: number = 1,
    limit: number = 10,
  ): Promise<{
    users: User[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    
    // Build search query
    const searchQuery = query
      ? {
          $or: [
            { email: { $regex: query, $options: 'i' } },
            { name: { $regex: query, $options: 'i' } },
          ],
        }
      : {};

    const [users, total] = await Promise.all([
      this.userModel
        .find(searchQuery)
        .select('_id name email avatarUrl kycStatus primaryWalletAddress')
        .skip(skip)
        .limit(limit)
        .exec(),
      this.userModel.countDocuments(searchQuery),
    ]);

    return {
      users,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findByWalletAddress(walletAddress: string): Promise<User | null> {
    return this.userModel
      .findOne({ 'walletAddresses.address': walletAddress.toLowerCase() })
      .exec();
  }

  async update(id: string, updateUserDto: UpdateUserDto): Promise<User> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel
      .findByIdAndUpdate(id, { $set: updateUserDto }, { new: true })
      .exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Invalidate user cache
    await this.invalidateUserCache(id, user.email);

    return user;
  }

  async remove(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(id).exec();
    const result = await this.userModel.findByIdAndDelete(id).exec();

    if (!result) {
      throw new NotFoundException('User not found');
    }

    // Invalidate user cache
    if (user) {
      await this.invalidateUserCache(id, user.email);
    }
  }

  async uploadAvatar(
    userId: string,
    file: Express.Multer.File,
  ): Promise<User> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Upload to Cloudinary
    const avatarUrl = await this.cloudinaryService.uploadAvatar(file, userId);

    // Update user with new avatar URL
    user.avatarUrl = avatarUrl;
    await user.save();

    // Invalidate user cache
    await this.invalidateUserCache(userId, user.email);

    return user;
  }

  /**
   * Invalidate user cache
   */
  private async invalidateUserCache(userId: string, email?: string): Promise<void> {
    await this.cacheService.del(`user:${userId}`);
    if (email) {
      await this.cacheService.del(`user:email:${email.toLowerCase()}`);
    }
  }

  async addWallet(userId: string, addWalletDto: AddWalletDto): Promise<User> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Verify wallet signature
    const isValid = await this.web3Service.verifySignature(
      addWalletDto.message,
      addWalletDto.signature,
      addWalletDto.walletAddress,
    );

    if (!isValid) {
      throw new BadRequestException('Invalid wallet signature');
    }

    // Check if wallet already exists for this user
    const walletExists = user.walletAddresses.some(
      (w) => w.address.toLowerCase() === addWalletDto.walletAddress.toLowerCase(),
    );

    if (walletExists) {
      throw new ConflictException('Wallet address already added');
    }

    // Check if wallet is already used by another user
    const existingUser = await this.findByWalletAddress(
      addWalletDto.walletAddress,
    );

    if (existingUser && existingUser._id.toString() !== userId) {
      throw new ConflictException(
        'Wallet address is already associated with another account',
      );
    }

    // If this should be primary, unset other primary wallets
    if (addWalletDto.isPrimary) {
      user.walletAddresses.forEach((w) => {
        w.isPrimary = false;
      });
    }

    // Add wallet
    user.walletAddresses.push({
      address: addWalletDto.walletAddress.toLowerCase(),
      isPrimary: addWalletDto.isPrimary || user.walletAddresses.length === 0,
      addedAt: new Date(),
    });

    return user.save();
  }

  async removeWallet(userId: string, walletAddress: string): Promise<User> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const walletIndex = user.walletAddresses.findIndex(
      (w) => w.address.toLowerCase() === walletAddress.toLowerCase(),
    );

    if (walletIndex === -1) {
      throw new NotFoundException('Wallet address not found');
    }

    const wasPrimary = user.walletAddresses[walletIndex].isPrimary;

    // Remove wallet
    user.walletAddresses.splice(walletIndex, 1);

    // If removed wallet was primary and there are other wallets, set first one as primary
    if (wasPrimary && user.walletAddresses.length > 0) {
      user.walletAddresses[0].isPrimary = true;
    }

    return user.save();
  }

  async setPrimaryWallet(userId: string, walletAddress: string): Promise<User> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const walletIndex = user.walletAddresses.findIndex(
      (w) => w.address.toLowerCase() === walletAddress.toLowerCase(),
    );

    if (walletIndex === -1) {
      throw new NotFoundException('Wallet address not found');
    }

    // Unset all primary flags
    user.walletAddresses.forEach((w) => {
      w.isPrimary = false;
    });

    // Set new primary
    user.walletAddresses[walletIndex].isPrimary = true;

    return user.save();
  }

  async getKycStatus(userId: string): Promise<{
    status: string;
    submittedAt: Date | null;
    reviewedAt: Date | null;
  }> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      status: user.kycStatus,
      submittedAt: user.kycSubmittedAt,
      reviewedAt: user.kycReviewedAt,
    };
  }

  async getUserWallet(userId: string, walletAddress: string): Promise<{
    address: string;
    isPrimary: boolean;
    addedAt: Date;
  }> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const wallet = user.walletAddresses.find(
      (w) => w.address.toLowerCase() === walletAddress.toLowerCase(),
    );

    if (!wallet) {
      throw new NotFoundException('Wallet address not found');
    }

    return {
      address: wallet.address,
      isPrimary: wallet.isPrimary,
      addedAt: wallet.addedAt,
    };
  }

  async updateKycData(
    userId: string,
    data: {
      kycStatus: string;
      kycData: any;
      kycSubmittedAt: Date;
    },
  ): Promise<User> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    user.kycStatus = data.kycStatus;
    user.kycData = data.kycData;
    user.kycSubmittedAt = data.kycSubmittedAt;

    return user.save();
  }

  async findByKycStatus(
    status: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    users: User[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;

    const [users, total] = await Promise.all([
      this.userModel
        .find({ kycStatus: status })
        .sort({ kycSubmittedAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-password')
        .exec(),
      this.userModel.countDocuments({ kycStatus: status }),
    ]);

    return {
      users,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async updateKycStatus(
    userId: string,
    status: 'approved' | 'rejected',
  ): Promise<User> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.kycStatus !== 'pending' && user.kycStatus !== 'pending_review') {
      throw new BadRequestException('No pending KYC submission to review');
    }

    user.kycStatus = status;
    user.kycReviewedAt = new Date();

    return user.save();
  }

  async countByKycStatus(status: string): Promise<number> {
    return this.userModel.countDocuments({ kycStatus: status });
  }

  async countApprovedToday(): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    return this.userModel.countDocuments({
      kycStatus: 'approved',
      kycReviewedAt: { $gte: today },
    });
  }
}
