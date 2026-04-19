import {
  Injectable,
  InternalServerErrorException,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ethers, Contract, Provider, Wallet, TransactionReceipt, TransactionResponse } from 'ethers';
import CircuitBreaker from 'opossum';

// Import contract ABIs
import * as AccessControlABI from '../../contracts-abi/contracts/AccessControl.sol/EyekonAccessControl.json';
import * as IdentityNFTABI from '../../contracts-abi/contracts/IdentityNFT.sol/IdentityNFT.json';
import * as CredentialRegistryABI from '../../contracts-abi/contracts/CredentialRegistry.sol/CredentialRegistry.json';
import * as TimelineABI from '../../contracts-abi/contracts/Timeline.sol/Timeline.json';
import * as PaymentSplitterABI from '../../contracts-abi/contracts/PaymentSplitter.sol/PaymentSplitter.json';

export interface TransactionOptions {
  gasLimit?: bigint;
  gasPrice?: bigint;
  value?: bigint;
}

@Injectable()
export class Web3Service implements OnModuleInit {
  private readonly logger = new Logger(Web3Service.name);
  private provider: Provider;
  private wsProvider: ethers.WebSocketProvider | null = null;
  private signer: Wallet;
  private accessControlContract: Contract;
  private identityNFTContract: Contract;
  private credentialRegistryContract: Contract;
  private timelineContract: Contract;
  private paymentSplitterContract: Contract;
  private circuitBreaker: CircuitBreaker;

  // Blockchain query cache for frequently accessed data
  private queryCache = new Map<string, { value: any; expiry: number }>();

  // Pending requests map for deduplication
  private pendingRequests = new Map<string, Promise<any>>();

  constructor(private configService: ConfigService) {
    // Initialize circuit breaker with more lenient settings for production
    // Alchemy free tier can handle bursts but needs recovery time
    this.circuitBreaker = new CircuitBreaker(this.executeRpcCall.bind(this), {
      timeout: 8000,  // 8 seconds — a healthy RPC should respond in <2s
      errorThresholdPercentage: 50, // Open if 50% of requests fail
      resetTimeout: 30000, // Test recovery after 30 seconds (was 60s)
      rollingCountTimeout: 60000,   // 1 minute rolling window
      rollingCountBuckets: 10,
      volumeThreshold: 3, // Only need 3 requests before opening circuit
      name: 'blockchain-rpc',
    });

    // Circuit breaker event handlers
    this.circuitBreaker.on('open', () => {
      this.logger.error('Circuit breaker opened - blockchain RPC is failing');
    });

    this.circuitBreaker.on('halfOpen', () => {
      this.logger.warn('Circuit breaker half-open - testing blockchain RPC');
    });

    this.circuitBreaker.on('close', () => {
      this.logger.log('Circuit breaker closed - blockchain RPC is healthy');
    });
  }

  async onModuleInit() {
    await this.connect();
  }

  /**
   * Initialize connection to blockchain.
   * Tries the configured POLYGON_RPC_URL first, then falls back to public
   * Polygon Amoy testnet endpoints if the primary is unavailable.
   */
  async connect(): Promise<void> {
    const privateKey = this.configService.get<string>('PRIVATE_KEY');
    if (!privateKey) {
      throw new InternalServerErrorException('PRIVATE_KEY environment variable is not set');
    }

    // Primary RPC + ordered fallback list for Polygon Amoy testnet
    const primaryRpc = this.configService.get<string>('POLYGON_RPC_URL');
    const rpcFallbacks = [
      primaryRpc,
      'https://rpc-amoy.polygon.technology',
      'https://polygon-amoy-bor-rpc.publicnode.com',
      'https://rpc.ankr.com/polygon_amoy',
    ].filter(Boolean) as string[];

    let connectedRpc: string | null = null;

    for (const rpcUrl of rpcFallbacks) {
      try {
        this.logger.log(`Trying RPC endpoint: ${rpcUrl.slice(0, 60)}...`);
        const testProvider = new ethers.JsonRpcProvider(rpcUrl);

        // Quick connectivity test — 5 second timeout
        const blockNum = await Promise.race([
          testProvider.getBlockNumber(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('RPC connection test timed out after 5s')), 5000),
          ),
        ]);

        this.logger.log(`✅ RPC connected: ${rpcUrl.slice(0, 60)}... (block #${blockNum})`);
        this.provider = testProvider;
        connectedRpc = rpcUrl;
        break;
      } catch (err) {
        this.logger.warn(`❌ RPC failed (${rpcUrl.slice(0, 60)}...): ${err.message}`);
      }
    }

    if (!connectedRpc || !this.provider) {
      throw new InternalServerErrorException(
        'All blockchain RPC endpoints failed. Check POLYGON_RPC_URL or network connectivity.',
      );
    }

    // Create signer with the working provider
    this.signer = new ethers.Wallet(privateKey, this.provider);

    // Initialize contracts
    const accessControlAddress = this.configService.get<string>('ACCESS_CONTROL_ADDRESS');
    const identityNFTAddress = this.configService.get<string>('IDENTITY_NFT_ADDRESS');
    const credentialRegistryAddress = this.configService.get<string>('CREDENTIAL_REGISTRY_ADDRESS');
    const timelineAddress = this.configService.get<string>('TIMELINE_ADDRESS');
    const paymentSplitterAddress = this.configService.get<string>('PAYMENT_SPLITTER_ADDRESS');

    if (accessControlAddress) {
      this.accessControlContract = new ethers.Contract(accessControlAddress, AccessControlABI.abi, this.signer);
    }
    if (identityNFTAddress) {
      this.identityNFTContract = new ethers.Contract(identityNFTAddress, IdentityNFTABI.abi, this.signer);
    }
    if (credentialRegistryAddress) {
      this.credentialRegistryContract = new ethers.Contract(credentialRegistryAddress, CredentialRegistryABI.abi, this.signer);
    }
    if (timelineAddress) {
      this.timelineContract = new ethers.Contract(timelineAddress, TimelineABI.abi, this.signer);
    }
    if (paymentSplitterAddress) {
      this.paymentSplitterContract = new ethers.Contract(paymentSplitterAddress, PaymentSplitterABI.abi, this.signer);
    }

    this.logger.log(`Web3 service connected via ${connectedRpc.slice(0, 60)}...`);
    
    // Try to set up WebSocket connection for event-based sync
    await this.setupWebSocketConnection(connectedRpc);
  }

  /**
   * Set up WebSocket connection for real-time events
   */
  private async setupWebSocketConnection(httpRpcUrl: string): Promise<void> {
    try {
      // Convert HTTP RPC URL to WebSocket URL for Alchemy
      let wsUrl = httpRpcUrl;
      if (httpRpcUrl.includes('alchemy.com')) {
        wsUrl = httpRpcUrl.replace('https://', 'wss://').replace('/v2/', '/v2/');
      } else {
        // For other providers, WebSocket might not be available
        this.logger.warn('WebSocket not available for this RPC provider');
        return;
      }

      this.logger.log(`Attempting WebSocket connection: ${wsUrl.slice(0, 60)}...`);
      this.wsProvider = new ethers.WebSocketProvider(wsUrl);
      
      // Test the connection
      await this.wsProvider.getBlockNumber();
      this.logger.log('✅ WebSocket connection established for real-time events');
      
    } catch (error) {
      this.logger.warn(`WebSocket connection failed: ${error.message}`);
      this.wsProvider = null;
    }
  }

  /**
   * Get WebSocket provider for real-time events
   */
  getWebSocketProvider(): ethers.WebSocketProvider | null {
    return this.wsProvider;
  }


  /**
   * Get provider instance
   */
  async getProvider(): Promise<Provider> {
    return this.provider;
  }

  /**
   * Get signer instance
   */
  async getSigner(): Promise<Wallet> {
    return this.signer;
  }

  /**
   * Get AccessControl contract instance
   */
  getAccessControlContract(): Contract {
    if (!this.accessControlContract) {
      throw new Error('AccessControl contract not initialized');
    }
    return this.accessControlContract;
  }

  /**
   * Get IdentityNFT contract instance
   */
  getIdentityContract(): Contract {
    if (!this.identityNFTContract) {
      throw new Error('IdentityNFT contract not initialized');
    }
    return this.identityNFTContract;
  }

  /**
   * Get CredentialRegistry contract instance
   */
  getCredentialContract(): Contract {
    if (!this.credentialRegistryContract) {
      throw new Error('CredentialRegistry contract not initialized');
    }
    return this.credentialRegistryContract;
  }

  /**
   * Get Timeline contract instance
   */
  getTimelineContract(): Contract {
    if (!this.timelineContract) {
      throw new Error('Timeline contract not initialized');
    }
    return this.timelineContract;
  }

  /**
   * Get PaymentSplitter contract instance
   */
  getPaymentSplitterContract(): Contract {
    if (!this.paymentSplitterContract) {
      throw new Error('PaymentSplitter contract not initialized');
    }
    return this.paymentSplitterContract;
  }

  /**
   * Send transaction with retry logic (3 retries with exponential backoff)
   */
  async sendTransaction(
    contract: Contract,
    method: string,
    params: any[],
    options?: TransactionOptions,
  ): Promise<TransactionReceipt> {
    const maxRetries = 3;
    let lastError: Error | undefined;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        this.logger.log(
          `Sending transaction: ${method}, attempt ${attempt + 1}/${maxRetries}`,
        );

        // Estimate gas if not provided
        let gasLimit = options?.gasLimit;
        if (!gasLimit) {
          gasLimit = await contract[method].estimateGas(...params, {
            value: options?.value || 0n,
          });
          // Add 20% buffer to gas estimate
          gasLimit = (gasLimit * 120n) / 100n;
        }

        // Send transaction
        const tx: TransactionResponse = await contract[method](...params, {
          gasLimit,
          gasPrice: options?.gasPrice,
          value: options?.value,
        });

        this.logger.log(`Transaction sent: ${tx.hash}`);

        // Wait for confirmation
        const receipt = await tx.wait();
        this.logger.log(
          `Transaction confirmed: ${tx.hash}, block: ${receipt?.blockNumber}`,
        );
        return receipt as TransactionReceipt;
      } catch (error) {
        lastError = error as Error;
        this.logger.error(
          `Transaction attempt ${attempt + 1} failed: ${lastError.message}`,
        );

        // If it's the last attempt, throw the error
        if (attempt === maxRetries - 1) {
          break;
        }

        // Exponential backoff: 2^attempt seconds
        const delay = Math.pow(2, attempt) * 1000;
        this.logger.log(`Retrying transaction in ${delay}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    this.logger.error(
      `Transaction failed after ${maxRetries} attempts: ${lastError?.message}`,
    );
    throw new InternalServerErrorException(
      `Transaction failed after ${maxRetries} attempts: ${lastError?.message || 'Unknown error'}`,
    );
  }

  /**
   * Estimate gas for a transaction
   */
  async estimateGas(
    contract: Contract,
    method: string,
    params: any[],
  ): Promise<bigint> {
    try {
      const gasEstimate = await contract[method].estimateGas(...params);
      return gasEstimate;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to estimate gas: ${error.message}`,
      );
    }
  }

  /**
   * Get current block number (with caching)
   */
  async getBlockNumber(): Promise<number> {
    // Cache block number for 5 seconds (blocks are produced every ~2 seconds on Polygon)
    return this.getCached(
      'blockNumber',
      () => this.getBlockNumberWithRetry(),
      5000, // 5 second TTL
    );
  }

  /**
   * Get transaction by hash (with deduplication)
   */
  async getTransaction(hash: string): Promise<TransactionResponse | null> {
    // Deduplicate concurrent requests for the same transaction
    return this.getWithDeduplication(
      `tx:${hash}`,
      () => this.getTransactionWithRetry(hash),
    );
  }

  /**
   * Wait for transaction confirmation
   */
  async waitForTransaction(
    hash: string,
    confirmations: number = 1,
  ): Promise<TransactionReceipt | null> {
    return this.retryWithBackoff(() =>
      this.provider.waitForTransaction(hash, confirmations),
    );
  }

  /**
   * Query events from a contract
   */
  async getEvents(
    contract: Contract,
    eventName: string,
    fromBlock: number,
    toBlock: number,
  ): Promise<any[]> {
    return this.getEventsWithRetry(contract, eventName, fromBlock, toBlock);
  }

  /**
   * Get wallet balance (with caching)
   */
  async getBalance(address: string): Promise<bigint> {
    // Cache balance for 10 seconds
    return this.getCached(
      `balance:${address.toLowerCase()}`,
      () => this.getBalanceWithRetry(address),
      10000, // 10 second TTL
    );
  }

  /**
   * Verify wallet signature
   */
  async verifySignature(
    message: string,
    signature: string,
    expectedAddress: string,
  ): Promise<boolean> {
    try {
      const recoveredAddress = ethers.verifyMessage(message, signature);
      return (
        recoveredAddress.toLowerCase() === expectedAddress.toLowerCase()
      );
    } catch (error) {
      return false;
    }
  }

  /**
   * Format ether value to wei
   */
  parseEther(value: string): bigint {
    return ethers.parseEther(value);
  }

  /**
   * Format wei value to ether
   */
  formatEther(value: bigint): string {
    return ethers.formatEther(value);
  }

  /**
   * Get transaction receipt (with caching and deduplication)
   */
  async getTransactionReceipt(
    hash: string,
  ): Promise<TransactionReceipt | null> {
    // Deduplicate concurrent requests
    return this.getWithDeduplication(
      `receipt:${hash}`,
      async () => {
        // Cache receipts for 60 seconds (receipts are immutable once confirmed)
        return this.getCached(
          `receipt:${hash}`,
          async () => {
            try {
              return await this.provider.getTransactionReceipt(hash);
            } catch (error) {
              throw new InternalServerErrorException(
                `Failed to get transaction receipt: ${error.message}`,
              );
            }
          },
          60000, // 60 second TTL (receipts don't change)
        );
      },
    );
  }

  /**
   * Execute RPC call with circuit breaker
   */
  private async executeRpcCall<T>(fn: () => Promise<T>): Promise<T> {
    return fn();
  }

  /**
   * Check if the circuit breaker is currently open (rejecting all calls)
   */
  isCircuitBreakerOpen(): boolean {
    return this.circuitBreaker.opened;
  }

  /**
   * Retry a function with exponential backoff.
   * Fails fast if the circuit breaker is open — no point retrying when the
   * breaker has already decided to stop traffic. This lets the breaker's
   * resetTimeout run its course so it can recover via half-open → closed.
   */
  private async retryWithBackoff<T>(
    fn: () => Promise<T>,
    maxRetries: number = 3,
    initialDelay: number = 1000,
  ): Promise<T> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        // Fail fast if the circuit breaker is open.
        // Retrying against an open breaker just hammers it with instant
        // rejections, pollutes logs, and delays the recovery timeout.
        if (this.circuitBreaker.opened) {
          throw new InternalServerErrorException(
            'Circuit breaker is open - blockchain RPC temporarily unavailable. Will retry after recovery timeout.',
          );
        }

        // Use circuit breaker for the call
        return await this.circuitBreaker.fire(fn);
      } catch (error) {
        lastError = error as Error;
        const isBreakOpen =
          lastError.message.includes('Breaker is open') ||
          lastError.message.includes('Circuit breaker is open');

        // If circuit is open, bail out immediately — retrying is pointless
        // and prevents the resetTimeout from completing.
        if (isBreakOpen) {
          this.logger.debug(
            `Circuit breaker open — skipping remaining ${maxRetries - attempt - 1} retry attempt(s)`,
          );
          break;
        }

        this.logger.warn(
          `Attempt ${attempt + 1}/${maxRetries} failed: ${lastError.message}`,
        );

        // If it's the last attempt, stop
        if (attempt === maxRetries - 1) {
          break;
        }

        // Exponential backoff: initialDelay * 2^attempt
        const delay = initialDelay * Math.pow(2, attempt);
        this.logger.log(`Retrying in ${delay}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    this.logger.error(
      `All ${maxRetries} retry attempts failed: ${lastError?.message}`,
      { stack: [lastError?.stack ?? null] },
    );
    throw new InternalServerErrorException(
      `Operation failed after ${maxRetries} attempts: ${lastError?.message || 'Unknown error'}`,
    );
  }

  /**
   * Get block number with retry
   */
  async getBlockNumberWithRetry(): Promise<number> {
    return this.retryWithBackoff(() => this.provider.getBlockNumber());
  }

  /**
   * Get transaction with retry
   */
  async getTransactionWithRetry(
    hash: string,
  ): Promise<TransactionResponse | null> {
    return this.retryWithBackoff(() => this.provider.getTransaction(hash));
  }

  /**
   * Get balance with retry
   */
  async getBalanceWithRetry(address: string): Promise<bigint> {
    return this.retryWithBackoff(() => this.provider.getBalance(address));
  }

  /**
   * Get transaction receipt with retry
   */
  async getTransactionReceiptWithRetry(
    hash: string,
  ): Promise<TransactionReceipt | null> {
    return this.retryWithBackoff(() =>
      this.provider.getTransactionReceipt(hash),
    );
  }

  /**
   * Query events with retry
   */
  async getEventsWithRetry(
    contract: Contract,
    eventName: string,
    fromBlock: number,
    toBlock: number,
  ): Promise<any[]> {
    return this.retryWithBackoff(async () => {
      const filter = contract.filters[eventName]();
      return await contract.queryFilter(filter, fromBlock, toBlock);
    });
  }

  /**
   * Get circuit breaker stats
   */
  getCircuitBreakerStats() {
    return {
      name: this.circuitBreaker.name,
      state: this.circuitBreaker.opened
        ? 'open'
        : this.circuitBreaker.halfOpen
          ? 'half-open'
          : 'closed',
      stats: this.circuitBreaker.stats,
    };
  }

  /**
   * Get cached value or execute function with caching.
   *
   * IMPORTANT: If there is no cached value and the circuit breaker is open,
   * this method will throw immediately (fast-fail) instead of waiting 45 s for
   * a TCP timeout. Callers should handle this gracefully.
   */
  async getCached<T>(
    key: string,
    fn: () => Promise<T>,
    ttlMs: number = 5000, // 5 seconds default
  ): Promise<T> {
    // Return cached value immediately — no RPC needed, breaker state irrelevant
    const cached = this.queryCache.get(key);
    if (cached && cached.expiry > Date.now()) {
      this.logger.debug(`Cache hit for ${key}`);
      return cached.value;
    }

    // Cache miss — we need to call the RPC. Fail fast if the breaker is open
    // instead of burning 45 s on a TCP timeout.
    if (this.circuitBreaker.opened) {
      throw new InternalServerErrorException(
        `Circuit breaker is open — skipping RPC call for "${key}". Will retry after recovery timeout.`,
      );
    }

    // Execute the function through the circuit breaker (so failures count)
    const value = await this.retryWithBackoff(fn, 1); // single attempt — caller decides retry policy
    this.queryCache.set(key, {
      value,
      expiry: Date.now() + ttlMs,
    });

    this.logger.debug(`Cache miss for ${key}, cached for ${ttlMs}ms`);
    return value;
  }


  /**
   * Deduplicate concurrent requests for the same data
   * Prevents multiple RPC calls for the same query
   */
  async getWithDeduplication<T>(
    key: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    // Check if request is already pending
    if (this.pendingRequests.has(key)) {
      this.logger.debug(`Request deduplication for ${key}`);
      return this.pendingRequests.get(key);
    }

    // Execute function and track pending request
    const promise = fn().finally(() => {
      this.pendingRequests.delete(key);
    });

    this.pendingRequests.set(key, promise);
    return promise;
  }

  /**
   * Batch multiple contract read calls into a single RPC request
   * Significantly reduces RPC calls for related queries
   */
  async batchContractCalls<T>(
    calls: Array<{
      contract: Contract;
      method: string;
      params: any[];
    }>,
  ): Promise<T[]> {
    try {
      // Execute all calls in parallel
      const promises = calls.map(({ contract, method, params }) =>
        contract[method](...params),
      );

      const results = await Promise.all(promises);
      this.logger.debug(`Batched ${calls.length} contract calls into 1 RPC request`);
      return results;
    } catch (error) {
      this.logger.error(`Batch contract calls failed: ${error.message}`);
      throw new InternalServerErrorException(
        `Batch contract calls failed: ${error.message}`,
      );
    }
  }

  /**
   * Clear query cache (useful for testing or manual cache invalidation)
   */
  clearQueryCache(): void {
    this.queryCache.clear();
    this.logger.log('Query cache cleared');
  }

  /**
   * Get query cache stats
   */
  getQueryCacheStats() {
    return {
      size: this.queryCache.size,
      pendingRequests: this.pendingRequests.size,
    };
  }
}
