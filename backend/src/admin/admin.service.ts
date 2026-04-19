import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../auth/schemas/user.schema';
import { Organization, OrganizationDocument } from '../organizations/schemas/organization.schema';
import { Identity, IdentityDocument } from '../identities/schemas/identity.schema';

@Injectable()
export class AdminService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Organization.name) private organizationModel: Model<OrganizationDocument>,
    @InjectModel(Identity.name) private identityModel: Model<IdentityDocument>,
  ) {}

  async getAllUsers(page: number = 1, limit: number = 20): Promise<{
    users: User[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const [users, total] = await Promise.all([
      this.userModel
        .find()
        .select('-passwordHash')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.userModel.countDocuments(),
    ]);

    return {
      users,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async suspendUser(userId: string): Promise<User> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.isActive) {
      throw new BadRequestException('User is already suspended');
    }

    user.isActive = false;
    return user.save();
  }

  async activateUser(userId: string): Promise<User> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.isActive) {
      throw new BadRequestException('User is already active');
    }

    user.isActive = true;
    return user.save();
  }

  async deleteUser(userId: string): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Prevent deleting admin users
    if (user.role === 'admin' || user.role === 'superadmin') {
      throw new BadRequestException('Cannot delete admin users');
    }

    await this.userModel.findByIdAndDelete(userId).exec();

    return { message: 'User deleted successfully' };
  }

  async getStats(): Promise<{
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    kycPending: number;
    kycApproved: number;
  }> {
    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      kycPending,
      kycApproved,
    ] = await Promise.all([
      this.userModel.countDocuments(),
      this.userModel.countDocuments({ isActive: true }),
      this.userModel.countDocuments({ isActive: false }),
      this.userModel.countDocuments({ kycStatus: 'pending_review' }),
      this.userModel.countDocuments({ kycStatus: 'approved' }),
    ]);

    return {
      totalUsers,
      activeUsers,
      suspendedUsers,
      kycPending,
      kycApproved,
    };
  }

  // Organization Management Methods

  async getAllOrganizations(page: number = 1, limit: number = 20): Promise<{
    organizations: Organization[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const [organizations, total] = await Promise.all([
      this.organizationModel
        .find()
        .populate('ownerUserId', 'email username name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.organizationModel.countDocuments(),
    ]);

    return {
      organizations,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async verifyOrganization(orgId: string): Promise<Organization> {
    if (!Types.ObjectId.isValid(orgId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const org = await this.organizationModel.findById(orgId).exec();

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    if (org.isVerified) {
      throw new BadRequestException('Organization is already verified');
    }

    org.isVerified = true;
    return org.save();
  }

  async suspendOrganization(orgId: string): Promise<Organization> {
    if (!Types.ObjectId.isValid(orgId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const org = await this.organizationModel.findById(orgId).exec();

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    if (!org.isActive) {
      throw new BadRequestException('Organization is already suspended');
    }

    org.isActive = false;
    return org.save();
  }

  async activateOrganization(orgId: string): Promise<Organization> {
    if (!Types.ObjectId.isValid(orgId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const org = await this.organizationModel.findById(orgId).exec();

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    if (org.isActive) {
      throw new BadRequestException('Organization is already active');
    }

    org.isActive = true;
    return org.save();
  }

  async deleteOrganization(orgId: string): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(orgId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const org = await this.organizationModel.findById(orgId).exec();

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    await this.organizationModel.findByIdAndDelete(orgId).exec();

    return { message: 'Organization deleted successfully' };
  }

  // Identity Management Methods

  async getAllIdentities(page: number = 1, limit: number = 20): Promise<{
    identities: Identity[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const [identities, total] = await Promise.all([
      this.identityModel
        .find()
        .populate('organizationId', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.identityModel.countDocuments(),
    ]);

    return {
      identities,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async suspendIdentity(identityId: string): Promise<Identity> {
    if (!Types.ObjectId.isValid(identityId)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const identity = await this.identityModel.findById(identityId).exec();

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    if (!identity.isActive) {
      throw new BadRequestException('Identity is already suspended');
    }

    identity.isActive = false;
    return identity.save();
  }

  async activateIdentity(identityId: string): Promise<Identity> {
    if (!Types.ObjectId.isValid(identityId)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const identity = await this.identityModel.findById(identityId).exec();

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    if (identity.isActive) {
      throw new BadRequestException('Identity is already active');
    }

    identity.isActive = true;
    return identity.save();
  }

  async deleteIdentity(identityId: string): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(identityId)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const identity = await this.identityModel.findById(identityId).exec();

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    await this.identityModel.findByIdAndDelete(identityId).exec();

    return { message: 'Identity deleted successfully' };
  }
}
