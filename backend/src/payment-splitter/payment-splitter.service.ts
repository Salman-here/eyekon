import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Web3Service } from '../web3/web3.service';
import { TransactionsService } from '../transactions/transactions.service';
import { IdentitiesService } from '../identities/identities.service';

export interface RoyaltyConfig {
  identityId: string;
  royaltyPercentage: number; // Basis points (100 = 1%, 10000 = 100%)
  recipients: string[];
  percentages: number[]; // Basis points
}

export interface PaymentSplit {
  recipient: string;
  amount: string;
}

@Injectable()
export class PaymentSplitterService {
  constructor(
    private web3Service: Web3Service,
    private transactionsService: TransactionsService,
    private identitiesService: IdentitiesService,
  ) {}

  /**
   * Configure royalty and payment splits for an identity
   */
  async configureRoyalty(
    identityId: string,
    royaltyPercentage: number,
    recipients: string[],
    percentages: number[],
    userId: string,
  ): Promise<{
    transactionHash: string;
    message: string;
  }> {
    // Validate inputs
    if (royaltyPercentage > 1000) {
      throw new BadRequestException('Royalty percentage cannot exceed 10% (1000 basis points)');
    }

    if (recipients.length !== percentages.length) {
      throw new BadRequestException('Recipients and percentages arrays must have same length');
    }

    if (recipients.length === 0) {
      throw new BadRequestException('Must have at least one recipient');
    }

    // Validate percentages sum to 100%
    const totalPercentage = percentages.reduce((sum, p) => sum + p, 0);
    if (totalPercentage !== 10000) {
      throw new BadRequestException('Percentages must sum to 100% (10000 basis points)');
    }

    // Get identity and verify ownership
    const identity = await this.identitiesService.findOne(identityId, userId);
    
    if (!identity.blockchainIdentityId) {
      throw new BadRequestException('Identity must be created on blockchain first');
    }

    try {
      // Call PaymentSplitter smart contract
      const contract = this.web3Service.getPaymentSplitterContract();
      
      const receipt = await this.web3Service.sendTransaction(
        contract,
        'configureRoyalty',
        [
          identity.blockchainIdentityId,
          royaltyPercentage,
          recipients,
          percentages,
        ],
      );

      // Record transaction
      await this.transactionsService.create({
        type: 'royalty_configuration',
        status: 'confirmed',
        transactionHash: receipt.hash,
        fromAddress: await this.web3Service.getSigner().then(s => s.address),
        toAddress: await contract.getAddress(),
        blockNumber: receipt.blockNumber,
        amount: '0',
        gasUsed: receipt.gasUsed.toString(),
        gasPriceWei: receipt.gasPrice?.toString() || '0',
        timestamp: new Date().toISOString(),
        identityId: identity._id.toString(),
        metadata: {
          identityId: identity._id.toString(),
          identityName: identity.name,
          blockchainIdentityId: identity.blockchainIdentityId,
          royaltyPercentage,
          royaltyPercentageDisplay: `${royaltyPercentage / 100}%`,
          recipientCount: recipients.length,
          recipients,
          percentages,
          percentagesDisplay: percentages.map(p => `${p / 100}%`),
        },
      });

      return {
        transactionHash: receipt.hash,
        message: 'Royalty configured successfully',
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get royalty info for an identity
   */
  async getRoyaltyInfo(
    identityId: string,
    salePrice: string,
  ): Promise<{
    recipients: string[];
    amounts: string[];
    totalRoyalty: string;
  }> {
    const identity = await this.identitiesService.findOne(identityId, undefined);
    
    if (!identity.blockchainIdentityId) {
      throw new BadRequestException('Identity not on blockchain');
    }

    try {
      const contract = this.web3Service.getPaymentSplitterContract();
      
      const [recipients, amounts] = await contract.getRoyaltyInfo(
        identity.blockchainIdentityId,
        salePrice,
      );

      const totalRoyalty = amounts.reduce(
        (sum: bigint, amount: bigint) => sum + amount,
        0n,
      ).toString();

      return {
        recipients,
        amounts: amounts.map((a: bigint) => a.toString()),
        totalRoyalty,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get pending withdrawal amount for a recipient
   */
  async getPendingWithdrawal(
    identityId: string,
    recipientAddress: string,
  ): Promise<string> {
    const identity = await this.identitiesService.findOne(identityId, undefined);
    
    if (!identity.blockchainIdentityId) {
      throw new BadRequestException('Identity not on blockchain');
    }

    try {
      const contract = this.web3Service.getPaymentSplitterContract();
      
      const amount = await contract.getPendingWithdrawal(
        identity.blockchainIdentityId,
        recipientAddress,
      );

      return amount.toString();
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get total pending withdrawals across all identities
   */
  async getTotalPendingWithdrawals(
    recipientAddress: string,
    identityIds: string[],
  ): Promise<string> {
    const blockchainIdentityIds: string[] = [];

    for (const identityId of identityIds) {
      const identity = await this.identitiesService.findOne(identityId, undefined);
      if (identity.blockchainIdentityId) {
        blockchainIdentityIds.push(identity.blockchainIdentityId);
      }
    }

    if (blockchainIdentityIds.length === 0) {
      return '0';
    }

    try {
      const contract = this.web3Service.getPaymentSplitterContract();
      
      const total = await contract.getTotalPendingWithdrawals(
        recipientAddress,
        blockchainIdentityIds,
      );

      return total.toString();
    } catch (error) {
      throw error;
    }
  }

  /**
   * Withdraw pending payments for a specific identity
   */
  async withdraw(
    identityId: string,
    userAddress: string,
  ): Promise<{
    transactionHash: string;
    amount: string;
  }> {
    const identity = await this.identitiesService.findOne(identityId, undefined);
    
    if (!identity.blockchainIdentityId) {
      throw new BadRequestException('Identity not on blockchain');
    }

    // Check pending amount first
    const pendingAmount = await this.getPendingWithdrawal(identityId, userAddress);
    
    if (pendingAmount === '0') {
      throw new BadRequestException('No pending withdrawals');
    }

    try {
      const contract = this.web3Service.getPaymentSplitterContract();
      
      const receipt = await this.web3Service.sendTransaction(
        contract,
        'withdraw',
        [identity.blockchainIdentityId],
      );

      // Record transaction
      await this.transactionsService.create({
        type: 'withdrawal',
        status: 'confirmed',
        transactionHash: receipt.hash,
        fromAddress: userAddress,
        toAddress: await contract.getAddress(),
        blockNumber: receipt.blockNumber,
        amount: pendingAmount,
        gasUsed: receipt.gasUsed.toString(),
        gasPriceWei: receipt.gasPrice?.toString() || '0',
        timestamp: new Date().toISOString(),
        identityId: identity._id.toString(),
        metadata: {
          identityId: identity._id.toString(),
          identityName: identity.name,
          blockchainIdentityId: identity.blockchainIdentityId,
          withdrawalAmount: pendingAmount,
          recipientAddress: userAddress,
        },
      });

      return {
        transactionHash: receipt.hash,
        amount: pendingAmount,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Withdraw all pending payments across multiple identities
   */
  async withdrawAll(
    identityIds: string[],
    userAddress: string,
  ): Promise<{
    transactionHash: string;
    totalAmount: string;
  }> {
    const blockchainIdentityIds: string[] = [];

    for (const identityId of identityIds) {
      const identity = await this.identitiesService.findOne(identityId, undefined);
      if (identity.blockchainIdentityId) {
        blockchainIdentityIds.push(identity.blockchainIdentityId);
      }
    }

    if (blockchainIdentityIds.length === 0) {
      throw new BadRequestException('No valid identities provided');
    }

    // Check total pending amount
    const totalPending = await this.getTotalPendingWithdrawals(
      userAddress,
      identityIds,
    );

    if (totalPending === '0') {
      throw new BadRequestException('No pending withdrawals');
    }

    try {
      const contract = this.web3Service.getPaymentSplitterContract();
      
      const receipt = await this.web3Service.sendTransaction(
        contract,
        'withdrawAll',
        [blockchainIdentityIds],
      );

      // Record transaction
      await this.transactionsService.create({
        type: 'withdrawal_all',
        status: 'confirmed',
        transactionHash: receipt.hash,
        fromAddress: userAddress,
        toAddress: await contract.getAddress(),
        blockNumber: receipt.blockNumber,
        amount: totalPending,
        gasUsed: receipt.gasUsed.toString(),
        gasPriceWei: receipt.gasPrice?.toString() || '0',
        timestamp: new Date().toISOString(),
        metadata: {
          totalAmount: totalPending,
          identityCount: blockchainIdentityIds.length,
          identityIds,
          blockchainIdentityIds,
          recipientAddress: userAddress,
        },
      });

      return {
        transactionHash: receipt.hash,
        totalAmount: totalPending,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get split configuration for an identity
   */
  async getSplits(identityId: string): Promise<{
    recipients: string[];
    percentages: number[];
  }> {
    const identity = await this.identitiesService.findOne(identityId, undefined);
    
    if (!identity.blockchainIdentityId) {
      throw new BadRequestException('Identity not on blockchain');
    }

    try {
      const contract = this.web3Service.getPaymentSplitterContract();
      
      const [recipients, percentages] = await contract.getSplits(
        identity.blockchainIdentityId,
      );

      return {
        recipients,
        percentages: percentages.map((p: number) => p),
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Check if royalty is configured for an identity
   */
  async isRoyaltyConfigured(identityId: string): Promise<boolean> {
    const identity = await this.identitiesService.findOne(identityId, undefined);
    
    if (!identity.blockchainIdentityId) {
      return false;
    }

    try {
      const contract = this.web3Service.getPaymentSplitterContract();
      
      return await contract.isRoyaltyConfigured(identity.blockchainIdentityId);
    } catch (error) {
      return false;
    }
  }

  /**
   * Get royalty percentage for an identity
   */
  async getRoyaltyPercentage(identityId: string): Promise<number> {
    const identity = await this.identitiesService.findOne(identityId, undefined);
    
    if (!identity.blockchainIdentityId) {
      throw new BadRequestException('Identity not on blockchain');
    }

    try {
      const contract = this.web3Service.getPaymentSplitterContract();
      
      return await contract.getRoyaltyPercentage(identity.blockchainIdentityId);
    } catch (error) {
      throw error;
    }
  }
}
