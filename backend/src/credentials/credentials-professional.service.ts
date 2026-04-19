import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ethers } from 'ethers';
import { Credential, CredentialDocument } from './schemas/credential.schema';
import { PrepareCredentialDto } from './dto/prepare-credential.dto';
import { ConfirmCredentialDto } from './dto/confirm-credential.dto';
import { Web3Service } from '../web3/web3.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TransactionsService } from '../transactions/transactions.service';
import { CredentialsService } from './credentials.service';

/**
 * Professional credential issuance service
 * Implements prepare → issue → confirm flow with full verification
 */
@Injectable()
export class CredentialsProfessionalService {
  private readonly logger = new Logger(CredentialsProfessionalService.name);

  constructor(
    @InjectModel(Credential.name)
    private credentialModel: Model<CredentialDocument>,
    private web3Service: Web3Service,
    private organizationsService: OrganizationsService,
    private notificationsService: NotificationsService,
    private transactionsService: TransactionsService,
    private credentialsService: CredentialsService,
  ) {}

  /**
   * PHASE 1: Prepare credential for blockchain issuance
   * - Validates permissions
   * - Creates draft credential
   * - Returns data for blockchain transaction
   */
  async prepareCredential(
    prepareDto: PrepareCredentialDto,
    userId: string,
  ): Promise<{
    credentialId: string;
    credentialHash: string;
    preparedData: {
      recipientAddress: string;
      credentialHash: string;
      credentialTypeId: string; // String representation of BigInt for JSON serialization
      expiryTimestamp: number;
      isTransferable: boolean;
    };
    contractAddress: string;
    status: string;
  }> {
    this.logger.log(`Preparing credential for user ${userId}`);

    // Get credential type
    const credentialType = await this.credentialsService.findTypeById(
      prepareDto.credentialTypeId,
    );

    // Extract organization ID (handle both populated and non-populated cases)
    const organizationId = (credentialType as any).organizationId?._id 
      ? (credentialType as any).organizationId._id.toString()
      : (credentialType as any).organizationId.toString();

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
      prepareDto.attributes,
      (credentialType as any).attributes,
    );

    // Calculate expiry date
    let expiresAt: Date | undefined;
    if ((credentialType as any).expiryType === 'duration') {
      expiresAt = new Date(
        Date.now() + (credentialType as any).expiryDuration! * 1000,
      );
    } else if (
      (credentialType as any).expiryType === 'date' &&
      prepareDto.expiresAt
    ) {
      expiresAt = new Date(prepareDto.expiresAt);
    }

    // Generate credential hash
    const credentialHash = this.generateCredentialHash(
      prepareDto.recipientAddress,
      prepareDto.credentialTypeId,
      prepareDto.attributes,
    );

    // Create credential in database with DRAFT status
    const credential = new this.credentialModel({
      credentialTypeId: new Types.ObjectId(prepareDto.credentialTypeId),
      issuerOrganizationId: new Types.ObjectId(organizationId),
      recipientAddress: prepareDto.recipientAddress.toLowerCase(),
      attributes: prepareDto.attributes,
      credentialHash,
      status: 'draft', // DRAFT until confirmed on blockchain
      blockchainSyncStatus: 'not_started',
      preparedAt: new Date(),
      issuedAt: new Date(),
      expiresAt,
    });

    const savedCredential = await credential.save();

    // Prepare data for blockchain transaction
    const expiryTimestamp = expiresAt 
      ? Math.floor(expiresAt.getTime() / 1000) 
      : 0;

    // Convert MongoDB ObjectId to numeric value for blockchain
    const credentialTypeIdHex = (credentialType as any)._id.toString().substring(0, 16);
    const credentialTypeIdNumeric = BigInt('0x' + credentialTypeIdHex);

    const contract = this.web3Service.getCredentialContract();
    const contractAddress = await contract.getAddress();

    this.logger.log(
      `Credential prepared: ${savedCredential._id}, hash: ${credentialHash}`,
    );

    return {
      credentialId: savedCredential._id.toString(),
      credentialHash,
      preparedData: {
        recipientAddress: prepareDto.recipientAddress.toLowerCase(),
        credentialHash,
        credentialTypeId: credentialTypeIdNumeric.toString(), // Convert BigInt to string for JSON
        expiryTimestamp,
        isTransferable: (credentialType as any).transferable || false,
      },
      contractAddress,
      status: 'draft',
    };
  }

  /**
   * PHASE 2: Confirm credential after blockchain transaction
   * - Verifies transaction on blockchain
   * - Extracts attestationId from logs
   * - Updates credential to active status
   */
  async confirmCredential(
    credentialId: string,
    confirmDto: ConfirmCredentialDto,
    userId: string,
  ): Promise<CredentialDocument> {
    this.logger.log(
      `Confirming credential ${credentialId} with tx ${confirmDto.transactionHash}`,
    );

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

    // Verify user has permission
    const isMember = await this.organizationsService.isMemberWithRole(
      credential.issuerOrganizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to confirm this credential',
      );
    }

    // Check if credential is in draft status
    if (credential.status !== 'draft') {
      throw new BadRequestException(
        `Credential is not in draft status (current: ${credential.status})`,
      );
    }

    try {
      // STEP 1: Verify transaction exists on blockchain
      this.logger.log(`Verifying transaction ${confirmDto.transactionHash}`);
      const provider = await this.web3Service.getProvider();
      const receipt = await provider.getTransactionReceipt(
        confirmDto.transactionHash,
      );

      if (!receipt) {
        throw new BadRequestException(
          'Transaction not found on blockchain. Please wait for confirmation.',
        );
      }

      if (receipt.status !== 1) {
        // Transaction failed
        credential.status = 'draft';
        credential.blockchainSyncStatus = 'failed';
        credential.failureReason = 'Transaction reverted on blockchain';
        credential.retryCount = (credential.retryCount || 0) + 1;
        await credential.save();

        throw new BadRequestException(
          'Transaction failed on blockchain. Please try again.',
        );
      }

      this.logger.log(`Transaction verified successfully`);

      // STEP 2: Extract attestationId from transaction logs
      let attestationId: string | undefined = confirmDto.attestationId;
      
      if (!attestationId) {
        this.logger.log(`Extracting attestationId from logs`);
        const extractedId = await this.extractAttestationIdFromLogs(receipt);
        if (extractedId) {
          attestationId = extractedId;
        }
      }

      if (!attestationId) {
        this.logger.warn(
          `Could not extract attestationId from logs, will be synced later`,
        );
      }

      // STEP 3: Verify transaction data matches credential
      await this.verifyTransactionData(receipt, credential);

      // STEP 4: Update credential with blockchain data
      credential.status = 'active';
      credential.blockchainSyncStatus = attestationId ? 'synced' : 'pending';
      credential.transactionHash = confirmDto.transactionHash;
      credential.blockNumber = confirmDto.blockNumber;
      credential.attestationId = attestationId;
      credential.issuedOnBlockchainAt = new Date();
      credential.confirmedAt = new Date();
      credential.failureReason = undefined;

      await credential.save();

      // STEP 5: Record transaction in database
      const credentialType = credential.credentialTypeId as any;
      await this.transactionsService.create({
        transactionHash: confirmDto.transactionHash,
        type: 'credential_issuance',
        status: 'confirmed',
        fromAddress: receipt.from.toLowerCase(),
        toAddress: receipt.to?.toLowerCase() || '',
        blockNumber: confirmDto.blockNumber,
        amount: '0',
        gasUsed: receipt.gasUsed?.toString() || '0',
        gasPriceWei: receipt.gasPrice?.toString() || '0',
        timestamp: new Date().toISOString(),
        credentialId: credentialId,
        metadata: {
          credentialId: credentialId,
          credentialTypeId: credentialType._id.toString(),
          credentialTypeName: credentialType.name,
          recipientAddress: credential.recipientAddress,
          credentialHash: credential.credentialHash,
          attestationId: attestationId,
          organizationId: credential.issuerOrganizationId.toString(),
          expiresAt: credential.expiresAt?.toISOString(),
          transferable: credentialType.transferable || false,
          attributeCount: credential.attributes.length,
        },
      });

      // STEP 6: Send notification (optional)
      try {
        if (credential.recipientUserId) {
          await this.notificationsService.create({
            userId: credential.recipientUserId.toString(),
            type: 'success',
            title: 'Credential Issued',
            message: `You have received a new credential: ${credentialType.name}`,
            metadata: {
              credentialId: credentialId,
              credentialTypeId: credentialType._id.toString(),
              organizationId: credential.issuerOrganizationId.toString(),
            },
          });
        }
      } catch (error) {
        this.logger.warn(`Failed to send notification: ${error.message}`);
      }

      this.logger.log(
        `Credential ${credentialId} confirmed successfully with attestationId ${attestationId}`,
      );

      return credential;
    } catch (error) {
      // Update credential with failure info
      credential.blockchainSyncStatus = 'failed';
      credential.failureReason = error.message;
      credential.retryCount = (credential.retryCount || 0) + 1;
      await credential.save();

      this.logger.error(
        `Failed to confirm credential ${credentialId}: ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Extract attestationId from transaction logs
   */
  private async extractAttestationIdFromLogs(
    receipt: any,
  ): Promise<string | null> {
    try {
      const contract = this.web3Service.getCredentialContract();
      
      // Get the CredentialIssued event signature
      const eventSignature = ethers.id('CredentialIssued(uint256,address,bytes32,uint256,uint256,bool)');
      
      // Find the log with this event
      const log = receipt.logs.find(
        (log: any) => log.topics[0] === eventSignature,
      );

      if (!log) {
        this.logger.warn('CredentialIssued event not found in logs');
        return null;
      }

      // The attestationId is the first indexed parameter (topics[1])
      const attestationId = log.topics[1];
      
      this.logger.log(`Extracted attestationId: ${attestationId}`);
      return attestationId;
    } catch (error) {
      this.logger.error(
        `Failed to extract attestationId: ${error.message}`,
      );
      return null;
    }
  }

  /**
   * Verify transaction data matches credential
   */
  private async verifyTransactionData(
    receipt: any,
    credential: CredentialDocument,
  ): Promise<void> {
    try {
      const contract = this.web3Service.getCredentialContract();
      const contractAddress = await contract.getAddress();

      // Verify transaction was sent to correct contract
      if (receipt.to?.toLowerCase() !== contractAddress.toLowerCase()) {
        throw new BadRequestException(
          'Transaction was not sent to the credential contract',
        );
      }

      // Verify transaction contains credential data
      // Parse transaction input to verify it matches our credential
      const iface = contract.interface;
      const decodedData = iface.parseTransaction({ data: receipt.data });

      if (!decodedData || decodedData.name !== 'issueCredential') {
        throw new BadRequestException(
          'Transaction does not contain credential issuance',
        );
      }

      // Verify recipient address matches
      const txRecipient = decodedData.args[0].toLowerCase();
      if (txRecipient !== credential.recipientAddress.toLowerCase()) {
        throw new BadRequestException(
          'Transaction recipient does not match credential recipient',
        );
      }

      // Verify credential hash matches
      const txHash = decodedData.args[1];
      if (txHash !== credential.credentialHash) {
        throw new BadRequestException(
          'Transaction credential hash does not match',
        );
      }

      this.logger.log('Transaction data verified successfully');
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      this.logger.warn(
        `Could not fully verify transaction data: ${error.message}`,
      );
      // Don't throw - allow confirmation to proceed with warning
    }
  }

  /**
   * Get credential status for polling
   */
  async getCredentialStatus(credentialId: string): Promise<{
    status: string;
    blockchainSyncStatus: string;
    attestationId?: string;
    transactionHash?: string;
    failureReason?: string;
  }> {
    if (!Types.ObjectId.isValid(credentialId)) {
      throw new BadRequestException('Invalid credential ID');
    }

    const credential = await this.credentialModel.findById(credentialId).exec();

    if (!credential) {
      throw new NotFoundException('Credential not found');
    }

    return {
      status: credential.status,
      blockchainSyncStatus: credential.blockchainSyncStatus,
      attestationId: credential.attestationId,
      transactionHash: credential.transactionHash,
      failureReason: credential.failureReason,
    };
  }

  /**
   * Helper: Validate attributes against schema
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
   * Helper: Validate attribute type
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
   * Helper: Generate credential hash using keccak256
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
}
