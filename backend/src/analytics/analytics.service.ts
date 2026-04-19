import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Identity, IdentityDocument } from '../identities/schemas/identity.schema';
import {
  IdentityOwnership,
  IdentityOwnershipDocument,
} from '../identities/schemas/identity-ownership.schema';
import {
  CredentialType,
  CredentialTypeDocument,
} from '../credentials/schemas/credential-type.schema';
import {
  Credential,
  CredentialDocument,
} from '../credentials/schemas/credential.schema';
import {
  Transaction,
  TransactionDocument,
} from '../transactions/schemas/transaction.schema';
import { User, UserDocument } from '../auth/schemas/user.schema';
import {
  Organization,
  OrganizationDocument,
} from '../organizations/schemas/organization.schema';

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectModel(Identity.name)
    private identityModel: Model<IdentityDocument>,
    @InjectModel(IdentityOwnership.name)
    private ownershipModel: Model<IdentityOwnershipDocument>,
    @InjectModel(CredentialType.name)
    private credentialTypeModel: Model<CredentialTypeDocument>,
    @InjectModel(Credential.name)
    private credentialModel: Model<CredentialDocument>,
    @InjectModel(Transaction.name)
    private transactionModel: Model<TransactionDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    @InjectModel(Organization.name)
    private organizationModel: Model<OrganizationDocument>,
  ) {}

  /**
   * Get identity analytics
   */
  async getIdentityAnalytics(
    identityId: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<{
    totalClaims: number;
    uniqueHolders: number;
    claimRate: number;
    claimsByDate: Array<{ date: string; count: number }>;
    topHolders: Array<{ address: string; editionNumber?: number; mintedAt: Date }>;
  }> {
    if (!Types.ObjectId.isValid(identityId)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const identity = await this.identityModel.findById(identityId).exec();

    if (!identity) {
      throw new BadRequestException('Identity not found');
    }

    // Build query for date range
    const ownershipQuery: any = { identityId: new Types.ObjectId(identityId) };
    if (startDate || endDate) {
      ownershipQuery.mintedAt = {};
      if (startDate) {
        ownershipQuery.mintedAt.$gte = startDate;
      }
      if (endDate) {
        ownershipQuery.mintedAt.$lte = endDate;
      }
    }

    // Get ownerships
    const ownerships = await this.ownershipModel
      .find(ownershipQuery)
      .sort({ mintedAt: -1 })
      .exec();

    // Calculate unique holders
    const uniqueAddresses = new Set(ownerships.map((o) => o.ownerAddress));
    const uniqueHolders = uniqueAddresses.size;

    // Calculate claim rate
    const claimRate = identity.maxSupply
      ? (identity.supply / identity.maxSupply) * 100
      : 100;

    // Group claims by date
    const claimsByDate = this.groupByDate(ownerships, 'mintedAt');

    // Get top holders
    const topHolders = ownerships.slice(0, 10).map((o) => ({
      address: o.ownerAddress,
      editionNumber: o.editionNumber,
      mintedAt: o.mintedAt,
    }));

    return {
      totalClaims: identity.totalClaims,
      uniqueHolders,
      claimRate: Math.round(claimRate * 100) / 100,
      claimsByDate,
      topHolders,
    };
  }

  /**
   * Get credential analytics
   */
  async getCredentialAnalytics(
    credentialTypeId: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<{
    totalIssued: number;
    activeCredentials: number;
    issuancesByDate: Array<{ date: string; count: number }>;
    revokedCount: number;
  }> {
    if (!Types.ObjectId.isValid(credentialTypeId)) {
      throw new BadRequestException('Invalid credential type ID');
    }

    const credentialType = await this.credentialTypeModel
      .findById(credentialTypeId)
      .exec();

    if (!credentialType) {
      throw new BadRequestException('Credential type not found');
    }

    // Build query for date range
    const credentialQuery: any = {
      credentialTypeId: new Types.ObjectId(credentialTypeId),
    };
    if (startDate || endDate) {
      credentialQuery.issuedAt = {};
      if (startDate) {
        credentialQuery.issuedAt.$gte = startDate;
      }
      if (endDate) {
        credentialQuery.issuedAt.$lte = endDate;
      }
    }

    // Get credentials
    const credentials = await this.credentialModel
      .find(credentialQuery)
      .sort({ issuedAt: -1 })
      .exec();

    // Count active credentials
    const activeCredentials = credentials.filter(
      (c) => c.status === 'active',
    ).length;

    // Count revoked credentials
    const revokedCount = credentials.filter(
      (c) => c.status === 'revoked',
    ).length;

    // Group issuances by date
    const issuancesByDate = this.groupByDate(credentials, 'issuedAt');

    return {
      totalIssued: credentialType.totalIssued,
      activeCredentials,
      issuancesByDate,
      revokedCount,
    };
  }

  /**
   * Get organization dashboard analytics
   */
  async getOrganizationDashboard(
    organizationId: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<{
    totalIdentities: number;
    totalCredentials: number;
    totalEarnings: string;
    activeUsers: number;
    engagementMetrics: {
      totalClaims: number;
      totalIssuances: number;
      totalTransactions: number;
    };
  }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const orgId = new Types.ObjectId(organizationId);

    // Build date query
    const dateQuery: any = {};
    if (startDate || endDate) {
      dateQuery.createdAt = {};
      if (startDate) {
        dateQuery.createdAt.$gte = startDate;
      }
      if (endDate) {
        dateQuery.createdAt.$lte = endDate;
      }
    }

    // Get counts
    const [
      totalIdentities,
      totalCredentialTypes,
      totalCredentials,
      transactions,
    ] = await Promise.all([
      this.identityModel
        .countDocuments({ organizationId: orgId, ...dateQuery })
        .exec(),
      this.credentialTypeModel
        .countDocuments({ organizationId: orgId, ...dateQuery })
        .exec(),
      this.credentialModel
        .countDocuments({ issuerOrganizationId: orgId, ...dateQuery })
        .exec(),
      this.transactionModel
        .find({
          organizationId: orgId,
          status: 'confirmed',
          ...dateQuery,
        })
        .exec(),
    ]);

    // Calculate total earnings
    let totalEarnings = BigInt(0);
    for (const tx of transactions) {
      totalEarnings += BigInt(tx.amount);
    }

    // Get unique users (from transactions)
    const uniqueUsers = new Set<string>();
    for (const tx of transactions) {
      if (tx.fromUserId) {
        uniqueUsers.add(tx.fromUserId.toString());
      }
      if (tx.toUserId) {
        uniqueUsers.add(tx.toUserId.toString());
      }
    }

    // Get engagement metrics
    const identities = await this.identityModel
      .find({ organizationId: orgId })
      .exec();
    const totalClaims = identities.reduce(
      (sum, identity) => sum + identity.totalClaims,
      0,
    );

    return {
      totalIdentities,
      totalCredentials: totalCredentialTypes,
      totalEarnings: totalEarnings.toString(),
      activeUsers: uniqueUsers.size,
      engagementMetrics: {
        totalClaims,
        totalIssuances: totalCredentials,
        totalTransactions: transactions.length,
      },
    };
  }

  /**
   * Get platform-wide analytics
   */
  async getPlatformAnalytics(
    startDate?: Date,
    endDate?: Date,
  ): Promise<{
    totalUsers: number;
    totalOrganizations: number;
    totalIdentities: number;
    totalCredentials: number;
    transactionVolume: string;
    activeUsers: number;
  }> {
    // Build date query
    const dateQuery: any = {};
    if (startDate || endDate) {
      dateQuery.createdAt = {};
      if (startDate) {
        dateQuery.createdAt.$gte = startDate;
      }
      if (endDate) {
        dateQuery.createdAt.$lte = endDate;
      }
    }

    // Get counts
    const [
      totalUsers,
      totalOrganizations,
      totalIdentities,
      totalCredentials,
      transactions,
    ] = await Promise.all([
      this.userModel.countDocuments(dateQuery).exec(),
      this.organizationModel.countDocuments(dateQuery).exec(),
      this.identityModel.countDocuments(dateQuery).exec(),
      this.credentialModel.countDocuments(dateQuery).exec(),
      this.transactionModel
        .find({ status: 'confirmed', ...dateQuery })
        .exec(),
    ]);

    // Calculate transaction volume
    let transactionVolume = BigInt(0);
    for (const tx of transactions) {
      transactionVolume += BigInt(tx.amount);
    }

    // Get active users (users with transactions)
    const uniqueUsers = new Set<string>();
    for (const tx of transactions) {
      if (tx.fromUserId) {
        uniqueUsers.add(tx.fromUserId.toString());
      }
      if (tx.toUserId) {
        uniqueUsers.add(tx.toUserId.toString());
      }
    }

    return {
      totalUsers,
      totalOrganizations,
      totalIdentities,
      totalCredentials,
      transactionVolume: transactionVolume.toString(),
      activeUsers: uniqueUsers.size,
    };
  }

  /**
   * Helper: Group documents by date
   */
  private groupByDate(
    documents: Array<{ [key: string]: any }>,
    dateField: string,
  ): Array<{ date: string; count: number }> {
    const grouped = new Map<string, number>();

    for (const doc of documents) {
      const date = new Date(doc[dateField]);
      const dateStr = date.toISOString().split('T')[0]; // YYYY-MM-DD

      const count = grouped.get(dateStr) || 0;
      grouped.set(dateStr, count + 1);
    }

    return Array.from(grouped.entries())
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
}
