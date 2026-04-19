import {
  Injectable,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Transaction, TransactionDocument } from './schemas/transaction.schema';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { Web3Service } from '../web3/web3.service';

@Injectable()
export class TransactionsService {
  private readonly logger = new Logger(TransactionsService.name);

  constructor(
    @InjectModel(Transaction.name)
    private transactionModel: Model<TransactionDocument>,
    private web3Service: Web3Service,
  ) {}

  /**
   * Record a new transaction with deduplication
   * CRITICAL: Prevents duplicate transactions from being created
   */
  async create(
    createTransactionDto: CreateTransactionDto,
  ): Promise<Transaction> {
    // DEDUPLICATION: Check if transaction already exists
    const existing = await this.transactionModel.findOne({
      transactionHash: createTransactionDto.transactionHash,
    }).exec();

    if (existing) {
      this.logger.debug(
        `Transaction ${createTransactionDto.transactionHash} already exists, returning existing`,
      );
      return existing;
    }

    const transaction = new this.transactionModel({
      ...createTransactionDto,
      fromUserId: createTransactionDto.fromUserId
        ? new Types.ObjectId(createTransactionDto.fromUserId)
        : undefined,
      toUserId: createTransactionDto.toUserId
        ? new Types.ObjectId(createTransactionDto.toUserId)
        : undefined,
      identityId: createTransactionDto.identityId
        ? new Types.ObjectId(createTransactionDto.identityId)
        : undefined,
      credentialId: createTransactionDto.credentialId
        ? new Types.ObjectId(createTransactionDto.credentialId)
        : undefined,
      organizationId: createTransactionDto.organizationId
        ? new Types.ObjectId(createTransactionDto.organizationId)
        : undefined,
      timestamp: createTransactionDto.timestamp
        ? new Date(createTransactionDto.timestamp)
        : new Date(),
      status: 'pending',
      confirmations: 0,
    });

    try {
      return await transaction.save();
    } catch (error: any) {
      // Handle duplicate key error (race condition)
      if (error.code === 11000) {
        this.logger.warn(
          `Duplicate transaction detected (race condition): ${createTransactionDto.transactionHash}`,
        );
        // Return the existing transaction
        const existing = await this.transactionModel.findOne({
          transactionHash: createTransactionDto.transactionHash,
        }).exec();
        if (existing) {
          return existing;
        }
      }
      throw error;
    }
  }

  /**
   * Find all transactions with filters
   */
  async findAll(filters: {
    userId?: string;
    organizationId?: string;
    fromAddress?: string;
    type?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    transactions: Transaction[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const { userId, organizationId, fromAddress, type, status, page = 1, limit = 20 } = filters;
    const skip = (page - 1) * limit;
    const query: any = {};

    if (userId) {
      if (!Types.ObjectId.isValid(userId)) {
        throw new BadRequestException('Invalid user ID');
      }
      query.$or = [
        { fromUserId: new Types.ObjectId(userId) },
        { toUserId: new Types.ObjectId(userId) },
      ];
    }

    if (fromAddress) {
      // Filter by wallet address (case-insensitive regex)
      query.fromAddress = new RegExp(`^${fromAddress}$`, 'i');
    }

    if (organizationId) {
      if (!Types.ObjectId.isValid(organizationId)) {
        throw new BadRequestException('Invalid organization ID');
      }
      query.organizationId = new Types.ObjectId(organizationId);
    }

    if (type) {
      query.type = type;
    }

    if (status) {
      query.status = status;
    }

    const [transactions, total] = await Promise.all([
      this.transactionModel
        .find(query)
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(limit)
        .populate('fromUserId', 'name email')
        .populate('toUserId', 'name email')
        .populate('identityId', 'name imageUrl')
        .populate('credentialId', 'credentialTypeId')
        .populate('organizationId', 'name logoUrl')
        .exec(),
      this.transactionModel.countDocuments(query),
    ]);

    return {
      transactions,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Find transaction by hash
   */
  async findByHash(hash: string): Promise<TransactionDocument> {
    const transaction = await this.transactionModel
      .findOne({ transactionHash: hash })
      .populate('fromUserId', 'name email')
      .populate('toUserId', 'name email')
      .populate('identityId', 'name imageUrl')
      .populate('credentialId', 'credentialTypeId')
      .populate('organizationId', 'name logoUrl')
      .exec();

    if (!transaction) {
      throw new NotFoundException('Transaction not found');
    }

    return transaction;
  }

  /**
   * Find transaction by ID
   */
  async findOne(id: string): Promise<TransactionDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid transaction ID');
    }

    const transaction = await this.transactionModel
      .findById(id)
      .populate('fromUserId', 'name email')
      .populate('toUserId', 'name email')
      .populate('identityId', 'name imageUrl')
      .populate('credentialId', 'credentialTypeId')
      .populate('organizationId', 'name logoUrl')
      .exec();

    if (!transaction) {
      throw new NotFoundException('Transaction not found');
    }

    return transaction;
  }

  /**
   * Update transaction status
   */
  async updateStatus(
    transactionHash: string,
    status: 'pending' | 'confirmed' | 'failed',
    confirmations?: number,
    errorMessage?: string,
  ): Promise<Transaction> {
    const transaction = await this.findByHash(transactionHash);

    transaction.status = status;

    if (confirmations !== undefined) {
      transaction.confirmations = confirmations;
    }

    if (errorMessage) {
      transaction.errorMessage = errorMessage;
    }

    return transaction.save();
  }

  /**
   * Get organization earnings
   * 
   * NOTE: This method aggregates transaction amounts that came from blockchain events.
   * Individual transaction amounts are NEVER calculated in backend - they come from
   * blockchain PaymentReceived/PaymentSplit events (see blockchain-sync.service.ts).
   * This method only performs read-only aggregation of blockchain-sourced values.
   */
  async getOrganizationEarnings(
    organizationId: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<{
    totalEarnings: string;
    earningsByIdentity: Array<{
      identityId: string;
      identityName: string;
      earnings: string;
      transactionCount: number;
    }>;
    transactionCount: number;
  }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const query: any = {
      organizationId: new Types.ObjectId(organizationId),
      status: 'confirmed',
      type: { $in: ['identity_purchase', 'identity_claim'] },
    };

    if (startDate || endDate) {
      query.timestamp = {};
      if (startDate) {
        query.timestamp.$gte = startDate;
      }
      if (endDate) {
        query.timestamp.$lte = endDate;
      }
    }

    const transactions = await this.transactionModel
      .find(query)
      .populate('identityId', 'name')
      .exec();

    // Calculate total earnings
    let totalEarnings = BigInt(0);
    const earningsByIdentity = new Map<
      string,
      { name: string; earnings: bigint; count: number }
    >();

    for (const tx of transactions) {
      const amount = BigInt(tx.amount);
      totalEarnings += amount;

      if (tx.identityId) {
        const identityId = tx.identityId.toString();
        const existing = earningsByIdentity.get(identityId);

        if (existing) {
          existing.earnings += amount;
          existing.count += 1;
        } else {
          earningsByIdentity.set(identityId, {
            name: (tx.identityId as any).name || 'Unknown',
            earnings: amount,
            count: 1,
          });
        }
      }
    }

    // Convert to array
    const earningsByIdentityArray = Array.from(
      earningsByIdentity.entries(),
    ).map(([identityId, data]) => ({
      identityId,
      identityName: data.name,
      earnings: data.earnings.toString(),
      transactionCount: data.count,
    }));

    return {
      totalEarnings: totalEarnings.toString(),
      earningsByIdentity: earningsByIdentityArray,
      transactionCount: transactions.length,
    };
  }

  /**
   * Get transaction history for a user
   */
  async getUserTransactionHistory(
    userId: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    transactions: Transaction[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    return this.findAll({ userId, page, limit });
  }

  /**
   * Monitor pending transactions and update status
   */
  async monitorPendingTransactions(): Promise<{
    updated: number;
    failed: number;
  }> {
    const pendingTransactions = await this.transactionModel
      .find({ status: 'pending' })
      .exec();

    let updated = 0;
    let failed = 0;

    for (const tx of pendingTransactions) {
      try {
        // Get transaction receipt from blockchain
        const receipt = await this.web3Service.waitForTransaction(
          tx.transactionHash,
          1,
        );

        if (receipt) {
          // Update confirmations
          const currentBlock = await this.web3Service.getBlockNumber();
          const confirmations = currentBlock - receipt.blockNumber + 1;

          // Consider confirmed after 12 confirmations
          if (confirmations >= 12) {
            tx.status = 'confirmed';
            tx.confirmations = confirmations;
            await tx.save();
            updated++;
          } else {
            tx.confirmations = confirmations;
            await tx.save();
          }
        }
      } catch (error) {
        // Transaction failed
        tx.status = 'failed';
        tx.errorMessage = error.message;
        await tx.save();
        failed++;
      }
    }

    return { updated, failed };
  }

  /**
   * Retry failed transaction with exponential backoff
   */
  async retryFailedTransaction(
    transactionHash: string,
    maxRetries: number = 3,
  ): Promise<Transaction> {
    const transaction = await this.findByHash(transactionHash);

    if (transaction.status !== 'failed') {
      throw new BadRequestException('Transaction is not in failed state');
    }

    let lastError: Error | undefined;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        // Check transaction status on blockchain
        const receipt = await this.web3Service.getTransactionReceipt(
          transactionHash,
        );

        if (receipt) {
          // Transaction actually succeeded
          const currentBlock = await this.web3Service.getBlockNumber();
          const confirmations = currentBlock - receipt.blockNumber + 1;

          transaction.status = confirmations >= 12 ? 'confirmed' : 'pending';
          transaction.confirmations = confirmations;
          transaction.errorMessage = undefined;
          return await transaction.save();
        }

        // Transaction not found, might be dropped
        if (attempt === maxRetries - 1) {
          throw new Error('Transaction not found on blockchain');
        }

        // Wait before retry with exponential backoff
        const delay = Math.pow(2, attempt) * 1000;
        await new Promise((resolve) => setTimeout(resolve, delay));
      } catch (error) {
        lastError = error as Error;

        if (attempt === maxRetries - 1) {
          transaction.errorMessage = `Retry failed: ${lastError.message}`;
          await transaction.save();
          throw new InternalServerErrorException(
            `Failed to retry transaction after ${maxRetries} attempts`,
          );
        }
      }
    }

    return transaction;
  }
}
