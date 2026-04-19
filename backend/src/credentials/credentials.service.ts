import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { InjectModel, InjectConnection } from '@nestjs/mongoose';
import { Model, Types, Connection } from 'mongoose';
import { ethers } from 'ethers';
import { withTransaction } from '../common/utils/transaction.util';
import {
  CredentialType,
  CredentialTypeDocument,
} from './schemas/credential-type.schema';
import { Credential, CredentialDocument } from './schemas/credential.schema';
import { CreateCredentialTypeDto } from './dto/create-credential-type.dto';
import { IssueCredentialDto } from './dto/issue-credential.dto';
import { RevokeCredentialDto } from './dto/revoke-credential.dto';
import { VerifyCredentialDto } from './dto/verify-credential.dto';
import { Web3Service } from '../web3/web3.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TransactionsService } from '../transactions/transactions.service';
import { CacheService } from '../common/cache/cache.service';
import { UsersService } from '../users/users.service';
import { EmailService } from '../email/email.service';

@Injectable()
export class CredentialsService {
  private readonly logger = new Logger(CredentialsService.name);

  constructor(
    @InjectModel(CredentialType.name)
    private credentialTypeModel: Model<CredentialTypeDocument>,
    @InjectModel(Credential.name)
    private credentialModel: Model<CredentialDocument>,
    @InjectConnection()
    private connection: Connection,
    private web3Service: Web3Service,
    private organizationsService: OrganizationsService,
    private notificationsService: NotificationsService,
    private transactionsService: TransactionsService,
    private cacheService: CacheService,
    private usersService: UsersService,
    private emailService: EmailService,
  ) {}

  /**
   * Create a new credential type
   */
  async createType(
    createCredentialTypeDto: CreateCredentialTypeDto,
    userId: string,
  ): Promise<CredentialType> {
    // Verify organization exists and user has permission
    const organization = await this.organizationsService.findOne(
      createCredentialTypeDto.organizationId,
    );

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // Check if organization is verified
    const isVerified = await this.organizationsService.isVerified(
      createCredentialTypeDto.organizationId,
    );

    if (!isVerified) {
      throw new ForbiddenException(
        'Organization must be verified to create credential types',
      );
    }

    // Check if user is a member with admin or owner role
    const isMember = await this.organizationsService.isMemberWithRole(
      createCredentialTypeDto.organizationId,
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to create credential types for this organization',
      );
    }

    // Validate attributes schema
    this.validateAttributesSchema(createCredentialTypeDto.attributes);

    // Validate expiry configuration
    if (
      createCredentialTypeDto.expiryType === 'duration' &&
      !createCredentialTypeDto.expiryDuration
    ) {
      throw new BadRequestException(
        'Expiry duration is required when expiry type is duration',
      );
    }

    const credentialType = new this.credentialTypeModel({
      ...createCredentialTypeDto,
      organizationId: new Types.ObjectId(
        createCredentialTypeDto.organizationId,
      ),
      totalIssued: 0,
      activeCount: 0,
      revokedCount: 0,
    });

    return credentialType.save();
  }

  /**
   * Validate attributes schema
   */
  private validateAttributesSchema(
    attributes: Array<{
      name: string;
      type: string;
      required: boolean;
      description?: string;
    }>,
  ): void {
    if (!attributes || attributes.length === 0) {
      throw new BadRequestException(
        'At least one attribute must be defined',
      );
    }

    const names = new Set<string>();
    for (const attr of attributes) {
      if (names.has(attr.name)) {
        throw new BadRequestException(
          `Duplicate attribute name: ${attr.name}`,
        );
      }
      names.add(attr.name);
    }
  }

  /**
   * Find all credential types
   */
  async findAllTypes(
    organizationId?: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    credentialTypes: CredentialType[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const query: any = {};

    if (organizationId) {
      if (!Types.ObjectId.isValid(organizationId)) {
        throw new BadRequestException('Invalid organization ID');
      }
      query.organizationId = new Types.ObjectId(organizationId);
    }

    const [credentialTypes, total] = await Promise.all([
      this.credentialTypeModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('organizationId', 'name logoUrl')
        .exec(),
      this.credentialTypeModel.countDocuments(query),
    ]);

    return {
      credentialTypes,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Find credential type by ID
   */
  async findTypeById(id: string): Promise<CredentialTypeDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid credential type ID');
    }

    // Use cache-aside pattern
    const cacheKey = `credential:type:${id}`;
    return await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const credentialType = await this.credentialTypeModel
          .findById(id)
          .populate('organizationId', 'name logoUrl')
          .exec();

        if (!credentialType) {
          throw new NotFoundException('Credential type not found');
        }

        return credentialType;
      },
      3600, // 1 hour TTL - credential types rarely change
    );
  }

  /**
   * Update credential type
   */
  async updateType(
    id: string,
    updateCredentialTypeDto: any,
    userId: string,
  ): Promise<CredentialTypeDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid credential type ID');
    }

    const credentialType = await this.credentialTypeModel
      .findById(id)
      .exec();

    if (!credentialType) {
      throw new NotFoundException('Credential type not found');
    }

    // Check if user has permission to update
    const isMember = await this.organizationsService.isMemberWithRole(
      credentialType.organizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to update this credential type',
      );
    }

    // Validate attributes schema if provided
    if (updateCredentialTypeDto.attributes) {
      this.validateAttributesSchema(updateCredentialTypeDto.attributes);
    }

    // Validate expiry configuration if provided
    if (
      updateCredentialTypeDto.expiryType === 'duration' &&
      !updateCredentialTypeDto.expiryDuration &&
      !credentialType.expiryDuration
    ) {
      throw new BadRequestException(
        'Expiry duration is required when expiry type is duration',
      );
    }

    // Update fields
    Object.assign(credentialType, updateCredentialTypeDto);

    // Invalidate cache
    await this.cacheService.del(`credential:type:${id}`);

    return credentialType.save();
  }

  /**
   * Delete credential type (soft delete)
   */
  async deleteType(id: string, userId: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid credential type ID');
    }

    const credentialType = await this.credentialTypeModel
      .findById(id)
      .exec();

    if (!credentialType) {
      throw new NotFoundException('Credential type not found');
    }

    // Check if user has permission to delete
    const isMember = await this.organizationsService.isMemberWithRole(
      credentialType.organizationId.toString(),
      userId,
      ['owner'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'Only organization owners can delete credential types',
      );
    }

    // Check if any credentials have been issued
    const issuedCount = await this.credentialModel
      .countDocuments({ credentialTypeId: credentialType._id })
      .exec();

    if (issuedCount > 0) {
      throw new BadRequestException(
        `Cannot delete credential type with ${issuedCount} issued credentials. Consider marking it as inactive instead.`,
      );
    }

    // Hard delete if no credentials issued
    await this.credentialTypeModel.findByIdAndDelete(id).exec();

    // Invalidate cache
    await this.cacheService.del(`credential:type:${id}`);
  }

  /**
   * Issue a credential
   * Phase 1: Validate and create DB record with pending status
   */
  async issueCredential(
    issueCredentialDto: IssueCredentialDto,
    userId: string,
  ): Promise<CredentialDocument> {
    // Get credential type
    const credentialType = await this.findTypeById(
      issueCredentialDto.credentialTypeId,
    );

    // Extract organization ID (handle both populated and non-populated cases)
    const organizationId = credentialType.organizationId?._id 
      ? credentialType.organizationId._id.toString()
      : credentialType.organizationId.toString();

    // Check if user has permission to issue
    const isMember = await this.organizationsService.isMemberWithRole(
      organizationId,
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to issue credentials for this organization',
      );
    }

    // Validate attributes against schema
    this.validateAttributes(
      issueCredentialDto.attributes,
      credentialType.attributes,
    );

    // Calculate expiry date
    let expiresAt: Date | undefined;
    if (credentialType.expiryType === 'duration') {
      expiresAt = new Date(
        Date.now() + credentialType.expiryDuration! * 1000,
      );
    } else if (
      credentialType.expiryType === 'date' &&
      issueCredentialDto.expiresAt
    ) {
      expiresAt = new Date(issueCredentialDto.expiresAt);
    }

    // Generate credential hash
    const credentialHash = this.generateCredentialHash(
      issueCredentialDto.recipientAddress,
      issueCredentialDto.credentialTypeId,
      issueCredentialDto.attributes,
    );

    // Look up recipient user by wallet address
    const recipientUser = await this.usersService.findByWalletAddress(
      issueCredentialDto.recipientAddress.toLowerCase(),
    );

    // Create credential in database with pending status
    const credential = new this.credentialModel({
      credentialTypeId: new Types.ObjectId(
        issueCredentialDto.credentialTypeId,
      ),
      issuerOrganizationId: new Types.ObjectId(organizationId),
      recipientAddress: issueCredentialDto.recipientAddress.toLowerCase(),
      recipientUserId: recipientUser?._id, // Link to user if found
      attributes: issueCredentialDto.attributes,
      credentialHash,
      status: 'active', // Credential is active once issued
      blockchainSyncStatus: issueCredentialDto.transactionHash ? 'pending' : 'pending', // Will be synced by blockchain sync service
      transactionHash: issueCredentialDto.transactionHash, // Optional: if frontend already issued on blockchain
      blockNumber: issueCredentialDto.blockNumber, // Optional: block number from frontend
      issuedAt: new Date(),
      expiresAt,
    });

    return credential.save();
  }

  /**
   * Issue credential on blockchain
   * Phase 2: Call blockchain and wait for confirmation
   */
  async issueOnBlockchain(
    credentialId: string,
    walletAddress: string,
  ): Promise<{
    transactionHash: string;
    status: 'pending';
    message: string;
  }> {
    if (!Types.ObjectId.isValid(credentialId)) {
      throw new BadRequestException('Invalid credential ID');
    }

    const credential = await this.credentialModel
      .findById(credentialId)
      .populate('credentialTypeId')
      .exec();

    if (!credential) {
      throw new NotFoundException('Credential not found');
    }

    // Check if already issued on blockchain
    if (credential.blockchainSyncStatus === 'synced') {
      throw new BadRequestException(
        'Credential is already issued on blockchain',
      );
    }

    // Check if issuance is already pending
    if (credential.blockchainSyncStatus === 'pending' && credential.transactionHash) {
      throw new BadRequestException(
        'Credential blockchain issuance is already pending',
      );
    }

    try {
      // Update status to pending
      credential.blockchainSyncStatus = 'pending';
      await credential.save();

      this.logger.log(
        `Issuing credential ${credentialId} on blockchain for wallet ${walletAddress}`,
      );

      const credentialType = credential.credentialTypeId as any;

      // Call blockchain to issue credential
      const contract = this.web3Service.getCredentialContract();
      const expiryTimestamp = credential.expiresAt 
        ? Math.floor(credential.expiresAt.getTime() / 1000) 
        : 0;

      // Convert MongoDB ObjectId to numeric value for blockchain
      // Take first 16 hex chars of ObjectId and convert to uint256
      const credentialTypeIdHex = credentialType._id.toString().substring(0, 16);
      const credentialTypeIdNumeric = BigInt('0x' + credentialTypeIdHex);

      const tx = await contract.issueCredential(
        credential.recipientAddress,
        credential.credentialHash,
        credentialTypeIdNumeric,
        expiryTimestamp,
        credentialType.transferable || false,
      );

      this.logger.log(
        `Credential issuance transaction sent: ${tx.hash}`,
      );

      // Update credential with transaction hash
      credential.transactionHash = tx.hash;
      await credential.save();

      // Record transaction in database
      await this.transactionsService.create({
        transactionHash: tx.hash,
        type: 'credential_issuance',
        status: 'pending',
        fromAddress: walletAddress.toLowerCase(),
        toAddress: await contract.getAddress(),
        blockNumber: 0,
        amount: '0',
        gasUsed: '0',
        gasPriceWei: '0',
        timestamp: new Date().toISOString(),
        credentialId: credentialId,
        metadata: {
          credentialId: credentialId,
          credentialTypeId: credentialType._id.toString(),
          credentialTypeName: credentialType.name,
          recipientAddress: credential.recipientAddress,
          credentialHash: credential.credentialHash,
          organizationId: credential.issuerOrganizationId.toString(),
          expiresAt: credential.expiresAt?.toISOString(),
          transferable: credentialType.transferable || false,
          attributeCount: credential.attributes.length,
        },
      });

      // The blockchain sync service will listen for the CredentialIssued event
      // and update the credential with the attestation ID when confirmed

      return {
        transactionHash: tx.hash,
        status: 'pending',
        message:
          'Credential issuance transaction submitted. Waiting for blockchain confirmation.',
      };
    } catch (error) {
      this.logger.error(
        `Failed to issue credential on blockchain: ${error.message}`,
        error.stack,
      );

      // Update status to failed
      credential.blockchainSyncStatus = 'failed';
      credential.blockchainSyncError = error.message;
      await credential.save();

      throw new BadRequestException(
        `Failed to issue credential on blockchain: ${error.message}`,
      );
    }
  }

  /**
   * Get blockchain issuance status for a credential
   */
  async getBlockchainStatus(credentialId: string): Promise<{
    status: string;
    attestationId?: string;
    transactionHash?: string;
    blockNumber?: number;
    error?: string;
  }> {
    if (!Types.ObjectId.isValid(credentialId)) {
      throw new BadRequestException('Invalid credential ID');
    }

    const credential = await this.credentialModel.findById(credentialId).exec();

    if (!credential) {
      throw new NotFoundException('Credential not found');
    }

    return {
      status: credential.blockchainSyncStatus || credential.status,
      attestationId: credential.attestationId,
      transactionHash: credential.transactionHash,
      blockNumber: credential.blockNumber,
      error: credential.blockchainSyncError,
    };
  }

  /**
   * Validate attributes against schema
   */
  private validateAttributes(
    attributes: Array<{ name: string; value: any }>,
    schema: Array<{
      name: string;
      type: string;
      required: boolean;
      description?: string;
    }>,
  ): void {
    // Check required attributes
    for (const schemaAttr of schema) {
      if (schemaAttr.required) {
        const found = attributes.find((attr) => attr.name === schemaAttr.name);
        if (!found) {
          throw new BadRequestException(
            `Required attribute missing: ${schemaAttr.name}`,
          );
        }

        // Validate type
        this.validateAttributeType(found.value, schemaAttr.type);
      }
    }

    // Check for unknown attributes
    for (const attr of attributes) {
      const found = schema.find((schemaAttr) => schemaAttr.name === attr.name);
      if (!found) {
        throw new BadRequestException(`Unknown attribute: ${attr.name}`);
      }
    }
  }

  /**
   * Validate attribute type
   */
  private validateAttributeType(value: any, expectedType: string): void {
    switch (expectedType) {
      case 'string':
        if (typeof value !== 'string') {
          throw new BadRequestException(
            `Attribute must be a string, got ${typeof value}`,
          );
        }
        break;
      case 'number':
        if (typeof value !== 'number') {
          throw new BadRequestException(
            `Attribute must be a number, got ${typeof value}`,
          );
        }
        break;
      case 'boolean':
        if (typeof value !== 'boolean') {
          throw new BadRequestException(
            `Attribute must be a boolean, got ${typeof value}`,
          );
        }
        break;
      case 'date':
        if (!(value instanceof Date) && isNaN(Date.parse(value))) {
          throw new BadRequestException('Attribute must be a valid date');
        }
        break;
    }
  }

  /**
   * Generate credential hash using keccak256
   */
  private generateCredentialHash(
    recipientAddress: string,
    credentialTypeId: string,
    attributes: Array<{ name: string; value: any }>,
  ): string {
    const data = JSON.stringify({
      recipient: recipientAddress.toLowerCase(),
      credentialType: credentialTypeId,
      attributes: attributes.sort((a, b) => a.name.localeCompare(b.name)),
      timestamp: Date.now(),
    });

    return ethers.keccak256(ethers.toUtf8Bytes(data));
  }

  /**
   * Revoke a credential
   */
  async revokeCredential(
    credentialId: string,
    revokeCredentialDto: RevokeCredentialDto,
    userId: string,
  ): Promise<CredentialDocument> {
    if (!Types.ObjectId.isValid(credentialId)) {
      throw new BadRequestException('Invalid credential ID');
    }

    const credential = await this.credentialModel
      .findById(credentialId)
      .populate('credentialTypeId')
      .exec();

    if (!credential) {
      throw new NotFoundException('Credential not found');
    }

    if (credential.status === 'revoked') {
      throw new BadRequestException('Credential is already revoked');
    }

    // Check if user has permission to revoke
    const isMember = await this.organizationsService.isMemberWithRole(
      credential.issuerOrganizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to revoke this credential',
      );
    }

    // Call smart contract to revoke
    try {
      const contract = this.web3Service.getCredentialContract();

      await this.web3Service.sendTransaction(
        contract,
        'revokeCredential',
        [credential.attestationId, revokeCredentialDto.reason],
      );

      // Update credential in database
      credential.status = 'revoked';
      credential.revokedAt = new Date();
      credential.revocationReason = revokeCredentialDto.reason;
      credential.revokedBy = new Types.ObjectId(userId);

      const savedCredential = await credential.save();

      // Update credential type stats
      const credentialType = await this.credentialTypeModel
        .findById(credential.credentialTypeId)
        .exec();

      if (credentialType) {
        credentialType.activeCount -= 1;
        credentialType.revokedCount += 1;
        await credentialType.save();
      }

      // Create notification for recipient
      try {
        if (credential.recipientUserId) {
          await this.notificationsService.create(
            credential.recipientUserId.toString(),
            'warning',
            'Credential Revoked',
            `Your credential has been revoked. Reason: ${revokeCredentialDto.reason}`,
            `/credentials/${credential._id}`,
            'Credential',
            credential._id.toString(),
          );
        }
      } catch (error) {
        console.error('Failed to create notification:', error);
      }

      return savedCredential;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to revoke credential: ${error.message}`,
      );
    }
  }

  /**
   * Verify a credential (BLOCKCHAIN SOURCE OF TRUTH)
   * Uses blockchain as primary source for validity and revocation status
   */
  async verifyCredential(
    verifyCredentialDto: VerifyCredentialDto,
  ): Promise<{
    isValid: boolean;
    credential?: Credential;
    issuer?: any;
    recipient?: string;
    issuedAt?: Date;
    expiresAt?: Date;
    isRevoked: boolean;
    revokedAt?: Date;
    revocationReason?: string;
    blockchainStatus?: any;
  }> {
    let credential: CredentialDocument | null = null;

    // Find credential by ID or attestation hash
    if (verifyCredentialDto.credentialId) {
      if (!Types.ObjectId.isValid(verifyCredentialDto.credentialId)) {
        throw new BadRequestException('Invalid credential ID');
      }
      credential = await this.credentialModel
        .findById(verifyCredentialDto.credentialId)
        .populate('credentialTypeId')
        .populate('issuerOrganizationId', 'name logoUrl')
        .exec();
    } else if (verifyCredentialDto.attestationHash) {
      credential = await this.credentialModel
        .findOne({ attestationId: verifyCredentialDto.attestationHash })
        .populate('credentialTypeId')
        .populate('issuerOrganizationId', 'name logoUrl')
        .exec();
    } else {
      throw new BadRequestException(
        'Either credentialId or attestationHash must be provided',
      );
    }

    if (!credential) {
      return {
        isValid: false,
        isRevoked: false,
      };
    }

    // If not yet synced to blockchain, use database fallback
    if (!credential.attestationId || credential.blockchainSyncStatus !== 'synced') {
      this.logger.warn(
        `Credential ${credential._id} not synced to blockchain, using database fallback`
      );
      
      const isExpired = credential.expiresAt && credential.expiresAt < new Date();
      
      return {
        isValid: credential.status === 'active' && !isExpired,
        credential,
        issuer: credential.issuerOrganizationId,
        recipient: credential.recipientAddress,
        issuedAt: credential.issuedAt,
        expiresAt: credential.expiresAt,
        isRevoked: credential.status === 'revoked',
        revokedAt: credential.revokedAt,
        revocationReason: credential.revocationReason,
      };
    }

    // Query blockchain for verification (SOURCE OF TRUTH)
    // Use cache for blockchain verification (expensive operation)
    const cacheKey = `credential:verify:${credential._id}:${credential.attestationId}`;
    
    try {
      const result = await this.cacheService.getOrSet(
        cacheKey,
        async () => {
          const contract = this.web3Service.getCredentialContract();
          const attestation = await contract.verifyCredential(
            credential.attestationId,
          );

          const blockchainStatus = {
            isValid: attestation.isValid,
            issuer: attestation.issuer,
            recipient: attestation.recipient,
            issuedAt: new Date(Number(attestation.issuedAt) * 1000),
            expiresAt: attestation.expiresAt
              ? new Date(Number(attestation.expiresAt) * 1000)
              : null,
            isRevoked: attestation.isRevoked,
          };

          // Blockchain is source of truth - use its status
          const isValid = blockchainStatus.isValid && !blockchainStatus.isRevoked;

          // Sync database status with blockchain if different
          if (blockchainStatus.isRevoked && credential.status !== 'revoked') {
            this.logger.warn(
              `Credential ${credential._id} is revoked on blockchain but not in database. Syncing...`
            );
            credential.status = 'revoked';
            credential.revokedAt = new Date();
            await credential.save();
          }

          return {
            isValid,
            credential,
            issuer: credential.issuerOrganizationId,
            recipient: credential.recipientAddress,
            issuedAt: credential.issuedAt,
            expiresAt: credential.expiresAt,
            isRevoked: blockchainStatus.isRevoked,
            revokedAt: credential.revokedAt,
            revocationReason: credential.revocationReason,
            blockchainStatus,
          };
        },
        300, // 5 minutes TTL - balance between freshness and performance
      );

      return result;
    } catch (error) {
      this.logger.error(
        `Failed to verify credential on blockchain: ${error.message}`,
        error.stack
      );
      throw new InternalServerErrorException(
        'Failed to verify credential on blockchain'
      );
    }
  }

  /**
   * Find all credentials with filtering
   */
  async findAll(
    userId?: string,
    organizationId?: string,
    status?: 'active' | 'expired' | 'revoked',
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    credentials: Credential[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const query: any = {};

    if (userId) {
      if (!Types.ObjectId.isValid(userId)) {
        throw new BadRequestException('Invalid user ID');
      }
      
      // Get user's wallet addresses
      const user = await this.usersService.findOne(userId);
      const walletAddresses = user?.walletAddresses 
        ? user.walletAddresses.map(w => w.address.toLowerCase())
        : [];
      
      // Query by recipientUserId OR recipientAddress (for credentials issued to wallet before user linked it)
      query.$or = [
        { recipientUserId: new Types.ObjectId(userId) },
        ...(walletAddresses.length > 0 
          ? [{ recipientAddress: { $in: walletAddresses } }]
          : []
        ),
      ];
      
      // If no wallet addresses and no recipientUserId match, still search by recipientUserId only
      if (walletAddresses.length === 0) {
        query.$or = [{ recipientUserId: new Types.ObjectId(userId) }];
      }
    }

    if (organizationId) {
      if (!Types.ObjectId.isValid(organizationId)) {
        throw new BadRequestException('Invalid organization ID');
      }
      query.issuerOrganizationId = new Types.ObjectId(organizationId);
    }

    if (status) {
      query.status = status;
    }

    const [credentials, total] = await Promise.all([
      this.credentialModel
        .find(query)
        .sort({ issuedAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('credentialTypeId', 'name description')
        .populate('issuerOrganizationId', 'name logoUrl')
        .populate('recipientUserId', 'email username')
        .exec(),
      this.credentialModel.countDocuments(query),
    ]);

    return {
      credentials,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Find credential by ID
   */
  async findOne(id: string): Promise<CredentialDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid credential ID');
    }

    // Use cache-aside pattern
    const cacheKey = `credential:${id}`;
    return await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const credential = await this.credentialModel
          .findById(id)
          .populate('credentialTypeId')
          .populate('issuerOrganizationId', 'name logoUrl')
          .populate('recipientUserId', 'name email')
          .exec();

        if (!credential) {
          throw new NotFoundException('Credential not found');
        }

        return credential;
      },
      600, // 10 minutes TTL - credentials can change status
    );
  }

  /**
   * Find credential by attestation ID (blockchain hash)
   */
  async findByAttestationId(attestationId: string): Promise<CredentialDocument> {
    if (!attestationId || !attestationId.startsWith('0x')) {
      throw new BadRequestException('Invalid attestation ID format');
    }

    // Use cache-aside pattern
    const cacheKey = `credential:attestation:${attestationId}`;
    return await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const credential = await this.credentialModel
          .findOne({ attestationId })
          .populate('credentialTypeId')
          .populate('issuerOrganizationId', 'name logoUrl')
          .populate('recipientUserId', 'name email')
          .exec();

        if (!credential) {
          throw new NotFoundException('Credential not found');
        }

        return credential;
      },
      600, // 10 minutes TTL - credentials can change status
    );
  }

  /**
   * Invalidate credential verification cache
   * Call this when credential status changes on blockchain (issued, revoked)
   */
  async invalidateCredentialCache(credentialId: string): Promise<void> {
    // Invalidate all caches for this credential
    await this.cacheService.del(`credential:${credentialId}`);
    await this.cacheService.delPattern(`credential:verify:${credentialId}:*`);
    this.logger.debug(`Invalidated credential cache for ${credentialId}`);
  }

  /**
   * Issue credential with invitation (simplified version without attributes)
   */
  async issueWithInvitation(
    credentialTypeId: string,
    recipientAddress: string,
    recipientUserId: string,
  ): Promise<CredentialDocument> {
    // Get credential type
    const credentialType = await this.findTypeById(credentialTypeId);

    // For invitation-based issuance, we'll use default/empty attributes
    // In a real implementation, you might want to pass attributes through the invitation
    const attributes: Array<{ name: string; value: any }> = [];

    // Fill in required attributes with default values
    for (const schemaAttr of credentialType.attributes) {
      if (schemaAttr.required) {
        let defaultValue: any;
        switch (schemaAttr.type) {
          case 'string':
            defaultValue = '';
            break;
          case 'number':
            defaultValue = 0;
            break;
          case 'boolean':
            defaultValue = false;
            break;
          case 'date':
            defaultValue = new Date();
            break;
        }
        attributes.push({ name: schemaAttr.name, value: defaultValue });
      }
    }

    // Calculate expiry date
    let expiresAt: Date | undefined;
    if (credentialType.expiryType === 'duration') {
      expiresAt = new Date(
        Date.now() + credentialType.expiryDuration! * 1000,
      );
    }

    // Generate credential hash
    const credentialHash = this.generateCredentialHash(
      recipientAddress,
      credentialTypeId,
      attributes,
    );

    // Call smart contract to create attestation
    try {
      const contract = this.web3Service.getCredentialContract();

      // Convert MongoDB ObjectId to numeric value for blockchain
      // Take first 16 hex chars of ObjectId and convert to uint256
      const credentialTypeIdHex = credentialType._id.toString().substring(0, 16);
      const credentialTypeIdNumeric = BigInt('0x' + credentialTypeIdHex);

      const receipt = await this.web3Service.sendTransaction(
        contract,
        'issueCredential',
        [
          recipientAddress,
          credentialHash,
          credentialTypeIdNumeric,
          expiresAt ? Math.floor(expiresAt.getTime() / 1000) : 0,
          credentialType.transferable,
        ],
      );

      // Extract attestation ID from event logs
      const issueEvent = receipt.logs.find((log: any) => {
        try {
          const parsed = contract.interface.parseLog(log);
          return parsed?.name === 'CredentialIssued';
        } catch {
          return false;
        }
      });

      let attestationId = '';
      if (issueEvent) {
        const parsed = contract.interface.parseLog(issueEvent);
        attestationId = parsed?.args?.attestationId || '';
      }

      // Store credential in database
      const credential = new this.credentialModel({
        credentialTypeId: new Types.ObjectId(credentialTypeId),
        issuerOrganizationId: credentialType.organizationId,
        recipientAddress: recipientAddress.toLowerCase(),
        recipientUserId: new Types.ObjectId(recipientUserId),
        attributes,
        credentialHash,
        attestationId,
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        status: 'active',
        issuedAt: new Date(),
        expiresAt,
      });

      const savedCredential = await credential.save();

      // Update credential type stats
      credentialType.totalIssued += 1;
      credentialType.activeCount += 1;
      await credentialType.save();

      // Create notification for recipient
      try {
        await this.notificationsService.create(
          recipientUserId,
          'success',
          'Credential Issued',
          `You have received a new credential: ${credentialType.name}`,
          `/credentials/${savedCredential._id}`,
          'Credential',
          savedCredential._id.toString(),
        );
      } catch (error) {
        console.error('Failed to create notification:', error);
      }

      return savedCredential;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to issue credential: ${error.message}`,
      );
    }
  }

  /**
   * Delete a credential (only draft credentials can be deleted)
   */
  async deleteCredential(
    credentialId: string,
    userId: string,
  ): Promise<void> {
    if (!Types.ObjectId.isValid(credentialId)) {
      throw new BadRequestException('Invalid credential ID');
    }

    const credential = await this.credentialModel
      .findById(credentialId)
      .populate('credentialTypeId')
      .exec();

    if (!credential) {
      throw new NotFoundException('Credential not found');
    }

    // Check if user has permission
    const isMember = await this.organizationsService.isMemberWithRole(
      credential.issuerOrganizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to delete this credential',
      );
    }

    // Only allow deleting draft credentials
    if (credential.status !== 'draft') {
      throw new ForbiddenException(
        'Only draft credentials can be deleted. Active credentials must be revoked instead.',
      );
    }

    await this.credentialModel.findByIdAndDelete(credentialId);
    this.logger.log(`Deleted draft credential ${credentialId}`);
  }
}

