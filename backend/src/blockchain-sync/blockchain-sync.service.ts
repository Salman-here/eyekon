import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import {
  BlockchainSync,
  BlockchainSyncDocument,
} from './schemas/blockchain-sync.schema';
import { OrganizationMember, OrganizationMemberDocument } from '../organizations/schemas/organization-member.schema';
import { Web3Service } from '../web3/web3.service';
import { IdentitiesService } from '../identities/identities.service';
import { CredentialsService } from '../credentials/credentials.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { TransactionsService } from '../transactions/transactions.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AdminAlertService } from '../common/services/admin-alert.service';
import { TimelinesService } from '../timelines/timelines.service';
import { BlockchainGateway } from '../websocket/websocket.gateway';
import { UsersService } from '../users/users.service';
import { EmailService } from '../email/email.service';

@Injectable()
export class BlockchainSyncService implements OnModuleInit {
  private readonly logger = new Logger(BlockchainSyncService.name);
  private isListening = false;
  private syncInProgress = false; // Prevent concurrent syncs

  constructor(
    @InjectModel(BlockchainSync.name)
    private blockchainSyncModel: Model<BlockchainSyncDocument>,
    @InjectModel(OrganizationMember.name)
    private memberModel: Model<OrganizationMemberDocument>,
    private web3Service: Web3Service,
    private configService: ConfigService,
    private identitiesService: IdentitiesService,
    private credentialsService: CredentialsService,
    private organizationsService: OrganizationsService,
    private transactionsService: TransactionsService,
    private activityService: ActivityService,
    private notificationsService: NotificationsService,
    private adminAlertService: AdminAlertService,
    private timelinesService: TimelinesService,
    private blockchainGateway: BlockchainGateway,
    private usersService: UsersService,
    private emailService: EmailService,
  ) { }

  async onModuleInit() {
    // Check if blockchain sync is enabled
    const syncEnabled = this.configService.get<string>('ENABLE_BLOCKCHAIN_SYNC', 'true');
    if (syncEnabled === 'false') {
      this.logger.warn('⚠️  Blockchain sync is DISABLED via ENABLE_BLOCKCHAIN_SYNC=false');
      this.logger.warn('⚠️  This instance will NOT sync blockchain events');
      return;
    }

    try {
      // Initialize sync state for contracts
      await this.initializeSyncState();

      // Use polling-based sync instead of event filters to avoid filter expiration
      // Event filters expire on RPC providers, causing "filter not found" errors
      this.logger.log('Using polling-based event sync (no event filters)');

      // Resume sync from last processed block in the background
      // This allows the HTTP server to start while sync continues
      this.resumeSyncInBackground();

      // Set up event-based sync instead of continuous polling
      this.setupEventBasedSync();
    } catch (error) {
      this.logger.error(`Failed to initialize blockchain sync: ${error.message}`, error.stack);
      // Don't throw - allow server to start even if sync fails
    }
  }

  /**
   * Set up event-based sync using WebSocket connection to Alchemy
   * This is much more efficient than polling and uses minimal API calls
   */
  private setupEventBasedSync(): void {
    try {
      // Use Alchemy WebSocket for real-time events (much more efficient)
      const wsProvider = this.web3Service.getWebSocketProvider();
      
      if (!wsProvider) {
        this.logger.warn('WebSocket provider not available, falling back to polling');
        this.setupContinuousPolling();
        return;
      }

      this.logger.log('Setting up event-based sync using WebSocket connection');

      // Listen for new blocks and sync only when new blocks arrive
      wsProvider.on('block', async (blockNumber) => {
        if (this.syncInProgress) {
          return; // Skip if sync already in progress
        }

        this.syncInProgress = true;
        try {
          // Only sync if we're behind by more than 2 blocks to avoid excessive calls
          const lastSyncedBlocks = await this.getLastSyncedBlocks();
          const minLastSynced = Math.min(...Object.values(lastSyncedBlocks));
          
          if (blockNumber - minLastSynced > 2) {
            this.logger.log(`New block ${blockNumber}, syncing from ${minLastSynced}`);
            await this.resumeSyncOnStartup();
          }
        } catch (error) {
          this.logger.warn(`Event-based sync error: ${error.message}`);
        } finally {
          this.syncInProgress = false;
        }
      });

      this.logger.log('Event-based sync started - will sync on new blocks only');
      
    } catch (error) {
      this.logger.error(`Failed to setup event-based sync: ${error.message}`);
      this.logger.log('Falling back to polling-based sync');
      this.setupContinuousPolling();
    }
  }

  /**
   * Get last synced block numbers for all contracts
   */
  private async getLastSyncedBlocks(): Promise<Record<string, number>> {
    const syncStates = await this.blockchainSyncModel.find({ status: 'active' });
    const blocks: Record<string, number> = {};
    
    for (const state of syncStates) {
      blocks[state.contractType] = state.lastSyncedBlock;
    }
    
    return blocks;
  }

  /**
   * FALLBACK: Set up continuous polling for new blockchain events
   * Only used if WebSocket connection fails
   */
  private setupContinuousPolling(): void {
    // Poll for new events every 300 seconds (5 minutes) - minimal usage
    // This is now a fallback only, event-based sync is preferred
    setInterval(async () => {
      // CRITICAL: Prevent concurrent syncs
      if (this.syncInProgress) {
        this.logger.debug('Sync already in progress, skipping this cycle');
        return;
      }

      this.syncInProgress = true;
      try {
        await this.resumeSyncOnStartup();
      } catch (error) {
        // Log error but don't crash - auto-recovery will handle it
        this.logger.warn(`Sync cycle error (will auto-retry): ${error.message}`);
      } finally {
        this.syncInProgress = false;
      }
    }, 300000); // 300 seconds (5 minutes) - fallback only

    this.logger.log('Continuous event polling started (300 second interval - fallback mode)');
  }

  /**
   * Resume sync in the background without blocking startup
   */
  private resumeSyncInBackground(): void {
    // Run sync in background after a short delay to allow server to start
    setTimeout(async () => {
      try {
        this.logger.log('Starting background sync from last processed blocks...');
        await this.resumeSyncOnStartup();
      } catch (error) {
        this.logger.error(
          `Background sync failed: ${error.message}`,
          error.stack,
        );
      }
    }, 5000); // 5 second delay to allow server to start
  }

  /**
   * Initialize sync state for all contracts
   */
  private async initializeSyncState(): Promise<void> {
    const identityNFTAddress = this.configService.get<string>(
      'IDENTITY_NFT_ADDRESS',
    );
    const credentialRegistryAddress = this.configService.get<string>(
      'CREDENTIAL_REGISTRY_ADDRESS',
    );
    const accessControlAddress = this.configService.get<string>(
      'ACCESS_CONTROL_ADDRESS',
    );
    // Temporarily disable Timeline and PaymentSplitter to reduce API usage
    // const timelineAddress = this.configService.get<string>(
    //   'TIMELINE_ADDRESS',
    // );
    // const paymentSplitterAddress = this.configService.get<string>(
    //   'PAYMENT_SPLITTER_ADDRESS',
    // );

    // Only sync essential contracts to reduce Alchemy API usage
    const contracts = [
      {
        address: identityNFTAddress,
        type: 'IdentityNFT' as const,
      },
      {
        address: credentialRegistryAddress,
        type: 'CredentialRegistry' as const,
      },
      {
        address: accessControlAddress,
        type: 'AccessControl' as const,
      },
      // Temporarily disabled to reduce API usage on free tier
      // {
      //   address: timelineAddress,
      //   type: 'Timeline' as const,
      // },
      // {
      //   address: paymentSplitterAddress,
      //   type: 'PaymentSplitter' as const,
      // },
    ];

    for (const contract of contracts) {
      if (contract.address) {
        const existing = await this.blockchainSyncModel.findOne({
          contractAddress: contract.address,
        });

        if (!existing) {
          await this.blockchainSyncModel.create({
            contractAddress: contract.address,
            contractType: contract.type,
            lastSyncedBlock: 0,
            status: 'active',
            totalEventsSynced: 0,
          });
          this.logger.log(
            `Initialized sync state for ${contract.type} at ${contract.address}`,
          );
        } else {
          this.logger.log(
            `Sync state already exists for ${contract.type} at block ${existing.lastSyncedBlock} (status: ${existing.status})`,
          );
        }
      }
    }
  }

  /**
   * Start listening to blockchain events
   * NOTE: This method is deprecated. We use polling-based sync instead.
   */
  async startListening(): Promise<void> {
    if (this.isListening) {
      this.logger.warn('Already listening to blockchain events');
      return;
    }

    this.isListening = true;
    this.logger.log('Blockchain event listeners are DISABLED - using polling-based sync instead');

    // Filter-based listeners are disabled to prevent "filter not found" errors
    // Polling-based sync (setupContinuousPolling) is more reliable

    /* DISABLED: Filter-based listeners
    try {
      // Set up event listeners for IdentityNFT contract
      await this.setupIdentityNFTListeners();

      // Set up event listeners for CredentialRegistry contract
      await this.setupCredentialRegistryListeners();

      // Set up event listeners for AccessControl contract
      await this.setupAccessControlListeners();

      // Set up event listeners for Timeline contract
      await this.setupTimelineListeners();

      // Set up event listeners for PaymentSplitter contract
      await this.setupPaymentSplitterListeners();

      this.logger.log('Blockchain event listeners started successfully');
    } catch (error) {
      this.logger.error(
        `Failed to start event listeners: ${error.message}`,
        error.stack,
      );
      this.isListening = false;
    }
    */
  }

  /**
   * Stop listening to blockchain events
   * NOTE: This method is deprecated. We use polling-based sync instead.
   */
  async stopListening(): Promise<void> {
    if (!this.isListening) {
      return;
    }

    this.isListening = false;
    this.logger.log('Blockchain event listeners are DISABLED - using polling-based sync instead');

    // No filters to remove since we're using polling-based sync

    /* DISABLED: Filter-based listener cleanup
    try {
      // Remove all listeners from contracts
      const identityContract = this.web3Service.getIdentityContract();
      const credentialContract = this.web3Service.getCredentialContract();
      const accessControlContract = this.web3Service.getAccessControlContract();
      const timelineContract = this.web3Service.getTimelineContract();
      const paymentSplitterContract = this.web3Service.getPaymentSplitterContract();

      identityContract.removeAllListeners();
      credentialContract.removeAllListeners();
      accessControlContract.removeAllListeners();
      timelineContract.removeAllListeners();
      paymentSplitterContract.removeAllListeners();

      this.logger.log('Stopped blockchain event listeners and removed all filters');
    } catch (error) {
      this.logger.error(`Error stopping listeners: ${error.message}`, error.stack);
    }
    */
  }

  /**
   * Set up event listeners for IdentityNFT contract
   * NOTE: Filter-based listeners are DISABLED to prevent filter expiration errors.
   * We use polling-based sync instead (see setupContinuousPolling).
   */
  private async setupIdentityNFTListeners(): Promise<void> {
    // DISABLED: Filter-based listeners cause "filter not found" errors on RPC providers
    // Polling-based sync is more reliable and professional
    this.logger.log('IdentityNFT event listeners DISABLED (using polling instead)');
    return;

    /* DISABLED CODE - kept for reference
    const contract = this.web3Service.getIdentityContract();

    // Listen for IdentityCreated events
    contract.on('IdentityCreated', async (identityId, creator, metadataURI, maxSupply, price, isMultiEdition, requiredPreviousId, holderDiscount, createdAt, event) => {
      try {
        await this.handleIdentityCreated({
          identityId: identityId.toString(),
          creator,
          metadataURI,
          maxSupply: maxSupply.toString(),
          price: price.toString(),
          isMultiEdition,
          requiredPreviousId: requiredPreviousId.toString(),
          holderDiscount: holderDiscount.toString(),
          createdAt: createdAt.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling IdentityCreated event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for IdentityMinted events
    contract.on('IdentityMinted', async (tokenId, identityId, owner, editionNumber, event) => {
      try {
        await this.handleIdentityMinted({
          tokenId: tokenId.toString(),
          identityId: identityId.toString(),
          owner,
          editionNumber: editionNumber.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling IdentityMinted event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for Transfer events
    contract.on('Transfer', async (from, to, tokenId, event) => {
      try {
        await this.handleIdentityTransferred({
          from,
          to,
          tokenId: tokenId.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling Transfer event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for PriceUpdated events
    contract.on('PriceUpdated', async (identityId, newPrice, event) => {
      try {
        await this.handlePriceUpdated({
          identityId: identityId.toString(),
          newPrice: newPrice.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling PriceUpdated event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for SupplyLimitSet events
    contract.on('SupplyLimitSet', async (identityId, limit, event) => {
      try {
        await this.handleSupplyLimitSet({
          identityId: identityId.toString(),
          limit: limit.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling SupplyLimitSet event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for IdentityClaimed events
    contract.on('IdentityClaimed', async (identityId, claimer, tokenId, pricePaid, event) => {
      try {
        await this.handleIdentityClaimed({
          identityId: identityId.toString(),
          claimer,
          tokenId: tokenId.toString(),
          pricePaid: pricePaid.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling IdentityClaimed event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for IdentityActiveStatusChanged events
    contract.on('IdentityActiveStatusChanged', async (identityId, isActive, event) => {
      try {
        await this.handleIdentityActiveStatusChanged({
          identityId: identityId.toString(),
          isActive,
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling IdentityActiveStatusChanged event: ${error.message}`,
          error.stack,
        );
      }
    });

    this.logger.log('IdentityNFT event listeners set up');
    */ // END DISABLED CODE
  }

  /**
   * Set up event listeners for CredentialRegistry contract
   * NOTE: Filter-based listeners are DISABLED to prevent filter expiration errors.
   * We use polling-based sync instead (see setupContinuousPolling).
   */
  private async setupCredentialRegistryListeners(): Promise<void> {
    // DISABLED: Filter-based listeners cause "filter not found" errors on RPC providers
    // Polling-based sync is more reliable and professional
    this.logger.log('CredentialRegistry event listeners DISABLED (using polling instead)');
    return;

    /* DISABLED CODE - kept for reference
    const contract = this.web3Service.getCredentialContract();

    // Listen for CredentialIssued events
    contract.on(
      'CredentialIssued',
      async (attestationId, issuer, recipient, credentialHash, issuedAt, event) => {
        try {
          await this.handleCredentialIssued({
            attestationId,
            issuer,
            recipient,
            credentialHash,
            issuedAt: issuedAt.toString(),
            transactionHash: event.log.transactionHash,
            blockNumber: event.log.blockNumber,
          });
        } catch (error) {
          this.logger.error(
            `Error handling CredentialIssued event: ${error.message}`,
            error.stack,
          );
        }
      },
    );

    // Listen for CredentialRevoked events
    contract.on(
      'CredentialRevoked',
      async (attestationId, issuer, reason, revokedAt, event) => {
        try {
          await this.handleCredentialRevoked({
            attestationId,
            issuer,
            reason,
            revokedAt: revokedAt.toString(),
            transactionHash: event.log.transactionHash,
            blockNumber: event.log.blockNumber,
          });
        } catch (error) {
          this.logger.error(
            `Error handling CredentialRevoked event: ${error.message}`,
            error.stack,
          );
        }
      },
    );

    // Listen for CredentialTransferred events
    contract.on(
      'CredentialTransferred',
      async (attestationId, from, to, transferredAt, event) => {
        try {
          await this.handleCredentialTransferred({
            attestationId,
            from,
            to,
            transferredAt: transferredAt.toString(),
            transactionHash: event.log.transactionHash,
            blockNumber: event.log.blockNumber,
          });
        } catch (error) {
          this.logger.error(
            `Error handling CredentialTransferred event: ${error.message}`,
            error.stack,
          );
        }
      },
    );

    this.logger.log('CredentialRegistry event listeners set up');
    */ // END DISABLED CODE
  }

  /**
   * Set up event listeners for AccessControl contract
   * NOTE: Filter-based listeners are DISABLED to prevent filter expiration errors.
   * We use polling-based sync instead (see setupContinuousPolling).
   */
  private async setupAccessControlListeners(): Promise<void> {
    // DISABLED: Filter-based listeners cause "filter not found" errors on RPC providers
    // Polling-based sync is more reliable and professional
    this.logger.log('AccessControl event listeners DISABLED (using polling instead)');
    return;

    /* DISABLED CODE - kept for reference
    const contract = this.web3Service.getAccessControlContract();

    // Listen for OrganizationRegistered events
    contract.on(
      'OrganizationRegistered',
      async (orgId, owner, name, event) => {
        try {
          await this.handleOrganizationRegistered({
            blockchainOrgId: orgId.toString(),
            owner,
            name,
            transactionHash: event.log.transactionHash,
            blockNumber: event.log.blockNumber,
          });
        } catch (error) {
          this.logger.error(
            `Error handling OrganizationRegistered event: ${error.message}`,
            error.stack,
          );
        }
      },
    );

    // Listen for MemberAdded events
    contract.on(
      'MemberAdded',
      async (orgId, member, role, event) => {
        try {
          await this.handleMemberAdded({
            blockchainOrgId: orgId.toString(),
            member,
            role,
            transactionHash: event.log.transactionHash,
            blockNumber: event.log.blockNumber,
          });
        } catch (error) {
          this.logger.error(
            `Error handling MemberAdded event: ${error.message}`,
            error.stack,
          );
        }
      },
    );

    // Listen for MemberRemoved events
    contract.on(
      'MemberRemoved',
      async (orgId, member, event) => {
        try {
          await this.handleMemberRemoved({
            blockchainOrgId: orgId.toString(),
            member,
            transactionHash: event.log.transactionHash,
            blockNumber: event.log.blockNumber,
          });
        } catch (error) {
          this.logger.error(
            `Error handling MemberRemoved event: ${error.message}`,
            error.stack,
          );
        }
      },
    );

    // Listen for MemberRoleUpdated events
    contract.on(
      'MemberRoleUpdated',
      async (orgId, member, newRole, event) => {
        try {
          await this.handleMemberRoleUpdated({
            blockchainOrgId: orgId.toString(),
            member,
            newRole,
            transactionHash: event.log.transactionHash,
            blockNumber: event.log.blockNumber,
          });
        } catch (error) {
          this.logger.error(
            `Error handling MemberRoleUpdated event: ${error.message}`,
            error.stack,
          );
        }
      },
    );

    // Listen for OwnershipTransferred events
    contract.on(
      'OwnershipTransferred',
      async (orgId, oldOwner, newOwner, event) => {
        try {
          await this.handleOwnershipTransferred({
            blockchainOrgId: orgId.toString(),
            oldOwner,
            newOwner,
            transactionHash: event.log.transactionHash,
            blockNumber: event.log.blockNumber,
          });
        } catch (error) {
          this.logger.error(
            `Error handling OwnershipTransferred event: ${error.message}`,
            error.stack,
          );
        }
      },
    );

    this.logger.log('AccessControl event listeners set up');
    */ // END DISABLED CODE
  }

  /**
   * Set up event listeners for Timeline contract
   * NOTE: Filter-based listeners are DISABLED to prevent filter expiration errors.
   * We use polling-based sync instead (see setupContinuousPolling).
   */
  private async setupTimelineListeners(): Promise<void> {
    const timelineAddress = this.configService.get<string>('TIMELINE_ADDRESS');
    if (!timelineAddress) {
      this.logger.warn('Timeline contract address not configured, skipping listeners');
      return;
    }

    // DISABLED: Filter-based listeners cause "filter not found" errors on RPC providers
    // Polling-based sync is more reliable and professional
    this.logger.log('Timeline event listeners DISABLED (using polling instead)');
    return;

    /* DISABLED CODE - kept for reference
    const contract = this.web3Service.getTimelineContract();

    // Listen for TimelineCreated events
    contract.on('TimelineCreated', async (timelineId, organizationId, name, totalChapters, holderDiscount, creator, createdAt, event) => {
      try {
        await this.handleTimelineCreated({
          timelineId: timelineId.toString(),
          organizationId: organizationId.toString(),
          name,
          totalChapters: totalChapters.toString(),
          holderDiscount: holderDiscount.toString(),
          creator,
          createdAt: createdAt.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling TimelineCreated event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for ChapterAdded events
    contract.on('ChapterAdded', async (timelineId, chapterNumber, identityId, requiresPrevious, addedAt, event) => {
      try {
        await this.handleChapterAdded({
          timelineId: timelineId.toString(),
          chapterNumber: chapterNumber.toString(),
          identityId: identityId.toString(),
          requiresPrevious,
          addedAt: addedAt.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling ChapterAdded event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for ChapterCompleted events
    contract.on('ChapterCompleted', async (timelineId, chapterNumber, user, completedAt, event) => {
      try {
        await this.handleChapterCompleted({
          timelineId: timelineId.toString(),
          chapterNumber: chapterNumber.toString(),
          user,
          completedAt: completedAt.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling ChapterCompleted event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for TimelineCompleted events
    contract.on('TimelineCompleted', async (timelineId, user, completedAt, event) => {
      try {
        await this.handleTimelineCompleted({
          timelineId: timelineId.toString(),
          user,
          completedAt: completedAt.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling TimelineCompleted event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for TimelineUpdated events
    contract.on('TimelineUpdated', async (timelineId, name, description, holderDiscount, isActive, event) => {
      try {
        await this.handleTimelineUpdated({
          timelineId: timelineId.toString(),
          name,
          description,
          holderDiscount: holderDiscount.toString(),
          isActive,
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling TimelineUpdated event: ${error.message}`,
          error.stack,
        );
      }
    });

    this.logger.log('Timeline event listeners set up');
    */ // END DISABLED CODE
  }

  /**
   * Set up event listeners for PaymentSplitter contract
   * NOTE: Filter-based listeners are DISABLED to prevent filter expiration errors.
   * We use polling-based sync instead (see setupContinuousPolling).
   */
  private async setupPaymentSplitterListeners(): Promise<void> {
    const paymentSplitterAddress = this.configService.get<string>('PAYMENT_SPLITTER_ADDRESS');
    if (!paymentSplitterAddress) {
      this.logger.warn('PaymentSplitter contract address not configured, skipping listeners');
      return;
    }

    // DISABLED: Filter-based listeners cause "filter not found" errors on RPC providers
    // Polling-based sync is more reliable and professional
    this.logger.log('PaymentSplitter event listeners DISABLED (using polling instead)');
    return;

    /* DISABLED CODE - kept for reference
    const contract = this.web3Service.getPaymentSplitterContract();

    // Listen for RoyaltyConfigured events
    contract.on('RoyaltyConfigured', async (identityId, royaltyPercentage, splitCount, event) => {
      try {
        await this.handleRoyaltyConfigured({
          identityId: identityId.toString(),
          royaltyPercentage: royaltyPercentage.toString(),
          splitCount: splitCount.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling RoyaltyConfigured event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for PaymentReceived events
    contract.on('PaymentReceived', async (identityId, payer, amount, isPrimarySale, event) => {
      try {
        await this.handlePaymentReceived({
          identityId: identityId.toString(),
          payer,
          amount: amount.toString(),
          isPrimarySale,
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling PaymentReceived event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for PaymentSplit events
    contract.on('PaymentSplit', async (identityId, recipient, amount, event) => {
      try {
        await this.handlePaymentSplit({
          identityId: identityId.toString(),
          recipient,
          amount: amount.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling PaymentSplit event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for Withdrawal events
    contract.on('Withdrawal', async (recipient, amount, event) => {
      try {
        await this.handleWithdrawal({
          recipient,
          amount: amount.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling Withdrawal event: ${error.message}`,
          error.stack,
        );
      }
    });

    // Listen for RoyaltyUpdated events
    contract.on('RoyaltyUpdated', async (identityId, newRoyaltyPercentage, event) => {
      try {
        await this.handleRoyaltyUpdated({
          identityId: identityId.toString(),
          newRoyaltyPercentage: newRoyaltyPercentage.toString(),
          transactionHash: event.log.transactionHash,
          blockNumber: event.log.blockNumber,
        });
      } catch (error) {
        this.logger.error(
          `Error handling RoyaltyUpdated event: ${error.message}`,
          error.stack,
        );
      }
    });

    this.logger.log('PaymentSplitter event listeners set up');
    */ // END DISABLED CODE
  }

  /**
   * Handle IdentityCreated event
   */
  private async handleIdentityCreated(eventData: {
    identityId: string;
    creator: string;
    metadataURI: string;
    maxSupply: string;
    price: string;
    isMultiEdition: boolean;
    requiredPreviousId: string;
    holderDiscount: string;
    createdAt: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing IdentityCreated event: identityId=${eventData.identityId}, creator=${eventData.creator}`,
    );

    try {
      // Find identity by IPFS hash from metadata URI
      const ipfsHash = eventData.metadataURI.replace('ipfs://', '').replace('https://ipfs.io/ipfs/', '');
      const identity = await this.identitiesService['identityModel']
        .findOne({ ipfsHash, blockchainSyncStatus: { $in: ['not_created', 'pending'] } })
        .exec();

      if (identity) {
        // Update identity with blockchain data
        identity.blockchainIdentityId = eventData.identityId;
        identity.blockchainCreatedAt = new Date(parseInt(eventData.createdAt) * 1000);
        identity.blockchainSyncStatus = 'synced';
        identity.blockchainSyncError = undefined;

        // Update fields from blockchain (blockchain is source of truth)
        identity.maxSupply = parseInt(eventData.maxSupply) || undefined;
        identity.price = eventData.price;
        identity.isFree = eventData.price === '0';
        identity.tokenStandard = eventData.isMultiEdition ? 'ERC1155' : 'ERC721';
        identity.holderDiscount = parseInt(eventData.holderDiscount) || undefined;

        await identity.save();

        this.logger.log(
          `Identity ${identity._id} synced with blockchain ID ${eventData.identityId}`,
        );

        // Create activity entry
        await this.activityService.create({
          type: 'identity_minted',
          actorAddress: eventData.creator,
          identityId: identity._id.toString(),
          title: 'Identity Created on Blockchain',
          description: `Identity "${identity.name}" was created on blockchain`,
          metadata: {
            blockchainIdentityId: eventData.identityId,
            creator: eventData.creator,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });
      } else {
        this.logger.warn(
          `Identity not found for IPFS hash ${ipfsHash}, blockchain ID ${eventData.identityId}. This might be an identity created directly on blockchain.`,
        );

        // TODO: In future, we could create the identity record here if it doesn't exist
        // This would support identities created directly via blockchain without backend
      }
    } catch (error) {
      this.logger.error(
        `Error syncing identity creation: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('IDENTITY_NFT_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`IdentityCreated event processed successfully`);
  }

  /**
   * Handle IdentityMinted event
   */
  private async handleIdentityMinted(eventData: {
    tokenId: string;
    identityId: string;
    owner: string;
    editionNumber: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing IdentityMinted event: tokenId=${eventData.tokenId}, identityId=${eventData.identityId}, owner=${eventData.owner}`,
    );

    try {
      // Find identity by blockchain identity ID (not IPFS hash!)
      const identity = await this.identitiesService['identityModel']
        .findOne({ blockchainIdentityId: eventData.identityId })
        .exec();

      if (identity) {
        // Record ownership in database
        await this.identitiesService['recordOwnership'](
          identity._id.toString(),
          eventData.tokenId,
          eventData.owner,
          eventData.transactionHash,
          eventData.blockNumber,
          1, // quantity
        );

        // Update identity stats
        identity.supply = (identity.supply || 0) + 1;
        identity.totalClaims = (identity.totalClaims || 0) + 1;
        await identity.save();

        this.logger.log(
          `Ownership recorded for identity ${identity._id} (blockchain ID ${eventData.identityId}), token ${eventData.tokenId}`,
        );
      } else {
        this.logger.warn(
          `Identity not found for blockchain ID ${eventData.identityId}, token ${eventData.tokenId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error recording ownership: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('IDENTITY_NFT_ADDRESS')!,
      eventData.blockNumber,
    );

    // Create activity entry
    await this.activityService.create({
      type: 'identity_minted',
      actorAddress: eventData.owner,
      identityId: undefined, // Would need to query by blockchain ID
      title: 'Identity Minted',
      description: `Identity NFT #${eventData.tokenId} was minted`,
      metadata: {
        tokenId: eventData.tokenId,
        blockchainIdentityId: eventData.identityId,
        owner: eventData.owner,
        editionNumber: eventData.editionNumber,
        transactionHash: eventData.transactionHash,
        blockNumber: eventData.blockNumber,
      },
      isPublic: true,
    });

    this.logger.log(`IdentityMinted event processed successfully`);
  }

  /**
   * Handle Transfer event
   */
  private async handleIdentityTransferred(eventData: {
    from: string;
    to: string;
    tokenId: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing Transfer event: tokenId=${eventData.tokenId}, from=${eventData.from}, to=${eventData.to}`,
    );

    // Skip mint transfers (from zero address)
    if (eventData.from === '0x0000000000000000000000000000000000000000') {
      return;
    }

    try {
      // Update ownership in database
      await this.identitiesService.updateOwnership(
        eventData.tokenId,
        eventData.to,
        eventData.transactionHash,
        eventData.blockNumber,
      );

      this.logger.log(
        `Ownership updated for token ${eventData.tokenId} to ${eventData.to}`,
      );

      // CACHE INVALIDATION: Invalidate ownership cache for both old and new owners
      try {
        // Get identity ID from token ID to invalidate cache
        const ownership = await this.identitiesService['ownershipModel']
          .findOne({ tokenId: eventData.tokenId })
          .exec();

        if (ownership) {
          // Invalidate cache for the identity
          await this.identitiesService.invalidateOwnershipCache(
            ownership.identityId.toString()
          );

          this.logger.log(
            `Ownership cache invalidated for identity ${ownership.identityId}`,
          );
        }
      } catch (cacheError) {
        this.logger.warn(
          `Failed to invalidate ownership cache: ${cacheError.message}`,
        );
        // Don't fail the entire handler if cache invalidation fails
      }
    } catch (error) {
      this.logger.error(
        `Error updating ownership: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('IDENTITY_NFT_ADDRESS')!,
      eventData.blockNumber,
    );

    // Create activity entry
    await this.activityService.create({
      type: 'transfer',
      actorAddress: eventData.from,
      targetAddress: eventData.to,
      identityId: undefined, // Would need to map tokenId to identity
      title: 'Identity Transferred',
      description: `Identity NFT #${eventData.tokenId} was transferred`,
      metadata: {
        tokenId: eventData.tokenId,
        from: eventData.from,
        to: eventData.to,
        transactionHash: eventData.transactionHash,
        blockNumber: eventData.blockNumber,
      },
      isPublic: true,
    });

    this.logger.log(`Transfer event processed successfully`);
  }

  /**
   * Handle CredentialIssued event
   */
  private async handleCredentialIssued(eventData: {
    attestationId: string;
    issuer: string;
    recipient: string;
    credentialHash: string;
    issuedAt: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing CredentialIssued event: attestationId=${eventData.attestationId}`,
    );

    try {
      // Find credential by hash and update with attestation ID
      const credential = await this.credentialsService['credentialModel']
        .findOne({ credentialHash: eventData.credentialHash })
        .exec();

      if (credential) {
        // Update credential with blockchain data
        credential.attestationId = eventData.attestationId;
        credential.transactionHash = eventData.transactionHash;
        credential.blockNumber = eventData.blockNumber;
        credential.status = 'active';
        credential.blockchainSyncStatus = 'synced';
        await credential.save();

        // Invalidate credential verification cache
        await this.credentialsService.invalidateCredentialCache(
          credential._id.toString()
        );

        this.logger.log(
          `Credential ${credential._id} updated with attestation ${eventData.attestationId}`,
        );

        // Emit WebSocket event for real-time frontend updates
        this.blockchainGateway.emitCredentialIssued({
          credentialId: credential._id.toString(),
          identityId: credential.credentialTypeId?.toString() || '',
          transactionHash: eventData.transactionHash,
          blockNumber: eventData.blockNumber,
          credentialHash: eventData.credentialHash,
        });

        // Find user by wallet address for notification
        const user = await this.usersService.findByWalletAddress(
          eventData.recipient.toLowerCase(),
        );

        if (user) {
          // Create notification for recipient
          await this.notificationsService.create({
            userId: user._id.toString(),
            type: 'info',
            title: 'Credential Issued',
            message: `You have received a new credential`,
            relatedEntityType: 'credential',
            relatedEntityId: credential._id.toString(),
          });

          this.logger.log(`Notification sent to user ${user._id}`);

          // Send email notification
          try {
            // Get credential type and organization details for email
            const credentialWithDetails = await this.credentialsService['credentialModel']
              .findById(credential._id)
              .populate('credentialTypeId')
              .populate('issuerOrganizationId')
              .exec();

            if (credentialWithDetails && user.email) {
              const credentialType = credentialWithDetails.credentialTypeId as any;
              const organization = credentialWithDetails.issuerOrganizationId as any;

              await this.emailService.sendCredentialIssuedEmail({
                to: user.email,
                userName: user.name || 'User',
                credentialType: credentialType?.name || 'Credential',
                issuerName: organization?.name || 'Organization',
                credentialId: credential._id.toString(),
              });

              this.logger.log(`Credential issued email sent to ${user.email}`);
            }
          } catch (error) {
            this.logger.error(`Failed to send credential issued email: ${error.message}`);
            // Don't fail the sync if email fails
          }
        }
      } else {
        this.logger.warn(
          `Credential not found for hash ${eventData.credentialHash}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error updating credential: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('CREDENTIAL_REGISTRY_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`CredentialIssued event processed successfully`);
  }

  /**
   * Handle CredentialRevoked event
   */
  private async handleCredentialRevoked(eventData: {
    attestationId: string;
    issuer: string;
    reason: string;
    revokedAt: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing CredentialRevoked event: attestationId=${eventData.attestationId}`,
    );

    try {
      // Find credential by attestation ID and update revocation status
      const credential = await this.credentialsService['credentialModel']
        .findOne({ attestationId: eventData.attestationId })
        .exec();

      if (credential) {
        // Update credential with revocation data
        credential.status = 'revoked';
        credential.revokedAt = new Date(parseInt(eventData.revokedAt) * 1000);
        credential.revocationReason = eventData.reason;
        await credential.save();

        // Invalidate credential verification cache
        await this.credentialsService.invalidateCredentialCache(
          credential._id.toString()
        );

        this.logger.log(
          `Credential ${credential._id} marked as revoked`,
        );

        // Find user by wallet address for notification
        const user = await this.credentialsService['userModel']
          .findOne({
            'walletAddresses.address': credential.recipientAddress.toLowerCase(),
          })
          .exec();

        if (user) {
          // Create notification for recipient
          await this.notificationsService.create({
            userId: user._id.toString(),
            type: 'warning',
            title: 'Credential Revoked',
            message: `One of your credentials has been revoked: ${eventData.reason}`,
            relatedEntityType: 'credential',
            relatedEntityId: credential._id.toString(),
          });

          this.logger.log(`Revocation notification sent to user ${user._id}`);
        }
      } else {
        this.logger.warn(
          `Credential not found for attestation ${eventData.attestationId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error updating credential revocation: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('CREDENTIAL_REGISTRY_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`CredentialRevoked event processed successfully`);
  }

  /**
   * Handle CredentialTransferred event
   */
  private async handleCredentialTransferred(eventData: {
    attestationId: string;
    from: string;
    to: string;
    transferredAt: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing CredentialTransferred event: attestationId=${eventData.attestationId}, from=${eventData.from}, to=${eventData.to}`,
    );

    try {
      // Find credential by attestation ID
      const credential = await this.credentialsService['credentialModel']
        .findOne({ attestationId: eventData.attestationId })
        .exec();

      if (credential) {
        // Update credential recipient address
        const previousRecipient = credential.recipientAddress;
        credential.recipientAddress = eventData.to.toLowerCase();
        await credential.save();

        this.logger.log(
          `Credential ${credential._id} transferred from ${previousRecipient} to ${eventData.to}`,
        );

        // Create activity entry
        await this.activityService.create({
          type: 'transfer',
          credentialId: credential._id.toString(),
          actorAddress: eventData.from,
          title: 'Credential Transferred',
          description: `Credential transferred from ${eventData.from} to ${eventData.to}`,
          metadata: {
            attestationId: eventData.attestationId,
            from: eventData.from,
            to: eventData.to,
            transferredAt: eventData.transferredAt,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: false,
        });

        // Find new recipient user and send notification
        const newRecipientUser = await this.identitiesService.findUserByWalletAddress(
          eventData.to,
        );

        if (newRecipientUser) {
          await this.notificationsService.create({
            userId: newRecipientUser._id.toString(),
            type: 'success',
            title: 'Credential Received',
            message: `You have received a credential via transfer`,
            relatedEntityType: 'credential',
            relatedEntityId: credential._id.toString(),
          });

          this.logger.log(`Transfer notification sent to user ${newRecipientUser._id}`);
        }
      } else {
        this.logger.warn(
          `Credential not found for attestation ${eventData.attestationId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error updating credential transfer: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('CREDENTIAL_REGISTRY_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`CredentialTransferred event processed successfully`);
  }

  /**
   * Handle OrganizationRegistered event
   */
  private async handleOrganizationRegistered(eventData: {
    blockchainOrgId: string;
    owner: string;
    name: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing OrganizationRegistered event: blockchainOrgId=${eventData.blockchainOrgId}, name=${eventData.name}`,
    );

    try {
      // First, try to find organization with pending blockchain registration
      let organization = await this.organizationsService.findPendingBlockchainRegistration(
        eventData.name,
        eventData.owner,
      );

      if (organization) {
        // Update existing organization with blockchain ID
        await this.organizationsService.updateBlockchainRegistration(
          organization._id.toString(),
          eventData.blockchainOrgId,
        );

        this.logger.log(
          `Organization ${organization._id} linked to blockchain org ${eventData.blockchainOrgId}`,
        );
      } else {
        // Organization doesn't exist in DB - create it (blockchain-first scenario)
        this.logger.log(
          `Creating new organization from blockchain event: ${eventData.name}`,
        );

        // Find user by wallet address
        const user = await this.identitiesService.findUserByWalletAddress(
          eventData.owner,
        );

        organization = await this.organizationsService.createFromBlockchainEvent({
          name: eventData.name,
          walletAddress: eventData.owner,
          blockchainOrgId: eventData.blockchainOrgId,
          ownerUserId: user?._id,
        });

        this.logger.log(
          `Created organization ${organization._id} from blockchain event`,
        );
      }

      // Find user by wallet address for notification
      const user = await this.organizationsService['userModel']
        .findOne({
          'walletAddresses.address': eventData.owner.toLowerCase(),
        })
        .exec();

      if (user) {
        // Create notification for owner
        await this.notificationsService.create({
          userId: user._id.toString(),
          type: 'success',
          title: 'Organization Registered on Blockchain',
          message: `${eventData.name} has been successfully registered on the blockchain with ID #${eventData.blockchainOrgId}`,
          relatedEntityType: 'organization',
          relatedEntityId: organization._id.toString(),
        });

        this.logger.log(`Registration notification sent to user ${user._id}`);
      }

      // Emit WebSocket event for real-time updates
      this.blockchainGateway.emitOrganizationRegistered({
        organizationId: organization._id.toString(),
        name: eventData.name,
        transactionHash: eventData.transactionHash,
        blockNumber: eventData.blockNumber,
        blockchainId: parseInt(eventData.blockchainOrgId),
      });
    } catch (error) {
      this.logger.error(
        `Error processing organization registration: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('ACCESS_CONTROL_ADDRESS')!,
      eventData.blockNumber,
    );

    // Create activity entry
    await this.activityService.create({
      type: 'organization_created',
      actorAddress: eventData.owner,
      title: 'Organization Registered',
      description: `Organization "${eventData.name}" registered on blockchain`,
      metadata: {
        blockchainOrgId: eventData.blockchainOrgId,
        name: eventData.name,
        owner: eventData.owner,
        transactionHash: eventData.transactionHash,
        blockNumber: eventData.blockNumber,
      },
      isPublic: true,
    });

    this.logger.log(`OrganizationRegistered event processed successfully`);
  }

  /**
   * Handle PriceUpdated event
   */
  private async handlePriceUpdated(eventData: {
    identityId: string;
    newPrice: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing PriceUpdated event: identityId=${eventData.identityId}, newPrice=${eventData.newPrice}`,
    );

    try {
      // Find identity by blockchain identity ID
      const identity = await this.identitiesService['identityModel']
        .findOne({ blockchainIdentityId: eventData.identityId })
        .exec();

      if (identity) {
        // Update identity price in database
        identity.price = eventData.newPrice;
        await identity.save();

        this.logger.log(
          `Identity ${identity._id} price updated to ${eventData.newPrice}`,
        );

        // Create activity entry
        await this.activityService.create({
          type: 'identity_updated',
          identityId: identity._id.toString(),
          title: 'Identity Price Updated',
          description: `Identity price updated to ${eventData.newPrice} wei`,
          metadata: {
            identityId: eventData.identityId,
            newPrice: eventData.newPrice,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });
      } else {
        this.logger.warn(
          `Identity not found for blockchain identity ID ${eventData.identityId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error updating identity price: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('IDENTITY_NFT_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`PriceUpdated event processed successfully`);
  }

  /**
   * Handle SupplyLimitSet event
   */
  private async handleSupplyLimitSet(eventData: {
    identityId: string;
    limit: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing SupplyLimitSet event: identityId=${eventData.identityId}, limit=${eventData.limit}`,
    );

    try {
      // Find identity by blockchain identity ID
      const identity = await this.identitiesService['identityModel']
        .findOne({ blockchainIdentityId: eventData.identityId })
        .exec();

      if (identity) {
        // Update identity max supply in database
        identity.maxSupply = parseInt(eventData.limit);
        await identity.save();

        this.logger.log(
          `Identity ${identity._id} max supply updated to ${eventData.limit}`,
        );

        // Create activity entry
        await this.activityService.create({
          type: 'identity_updated',
          identityId: identity._id.toString(),
          title: 'Identity Supply Limit Updated',
          description: `Identity supply limit updated to ${eventData.limit}`,
          metadata: {
            identityId: eventData.identityId,
            limit: eventData.limit,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });
      } else {
        this.logger.warn(
          `Identity not found for blockchain identity ID ${eventData.identityId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error updating identity supply limit: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('IDENTITY_NFT_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`SupplyLimitSet event processed successfully`);
  }

  /**
   * Handle IdentityClaimed event
   */
  private async handleIdentityClaimed(eventData: {
    identityId: string;
    claimer: string;
    tokenId: string;
    pricePaid: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    // Normalize claimer address to lowercase for consistent lookups
    const normalizedClaimer = eventData.claimer.toLowerCase();

    this.logger.log(
      `[IdentityClaim] Processing event: identityId=${eventData.identityId}, claimer=${normalizedClaimer}, tokenId=${eventData.tokenId}, txHash=${eventData.transactionHash}`,
    );

    try {
      // Find identity by blockchain identity ID
      const identity = await this.identitiesService['identityModel']
        .findOne({ blockchainIdentityId: eventData.identityId })
        .exec();

      if (identity) {
        this.logger.log(`[IdentityClaim] Found identity: ${identity._id} (${identity.name})`);

        // Record ownership in database
        await this.identitiesService['recordOwnership'](
          identity._id.toString(),
          eventData.tokenId,
          normalizedClaimer,
          eventData.transactionHash,
          eventData.blockNumber,
          1, // quantity
        );
        this.logger.log(`[IdentityClaim] Recorded ownership for ${normalizedClaimer}`);

        // Update identity stats
        identity.supply = (identity.supply || 0) + 1;
        identity.totalClaims = (identity.totalClaims || 0) + 1;

        // Update unique holders count
        const uniqueHolders = await this.identitiesService['ownershipModel']
          .distinct('ownerAddress', { identityId: identity._id })
          .exec();
        identity.uniqueHolders = uniqueHolders.length;

        await identity.save();

        this.logger.log(
          `[IdentityClaim] Updated identity stats: supply=${identity.supply}, totalClaims=${identity.totalClaims}, uniqueHolders=${identity.uniqueHolders}`,
        );

        // Find user by wallet address for notification
        this.logger.log(`[IdentityClaim] Looking up user by wallet: ${normalizedClaimer}`);
        const user = await this.identitiesService.findUserByWalletAddress(
          normalizedClaimer
        );
        this.logger.log(`[IdentityClaim] User lookup result: ${user ? `Found user ${user._id} (${user.email})` : 'No user found'}`);

        if (!user) {
          this.logger.warn(`[IdentityClaim] WARNING: No user found for wallet ${normalizedClaimer}. Email will not be sent and transaction will not be linked to a user.`);
        }

        if (user) {
          // Create notification for claimer
          await this.notificationsService.create({
            userId: user._id.toString(),
            type: 'success',
            title: 'Identity Claimed',
            message: `You successfully claimed "${identity.name}"${eventData.pricePaid !== '0' ? ` for ${eventData.pricePaid} wei` : ''}`,
            relatedEntityType: 'identity',
            relatedEntityId: identity._id.toString(),
          });
          this.logger.log(`[IdentityClaim] Notification created for user ${user._id}`);

          // Send email notification
          if (user.email) {
            this.logger.log(`[IdentityClaim] Attempting to send email to ${user.email}`);
            try {
              // Get organization or creator name for email
              const populatedIdentity = await this.identitiesService['identityModel']
                .findById(identity._id)
                .populate('organizationId')
                .populate('creatorId')
                .exec();

              // Use organization name if available, otherwise use creator name
              let creatorOrOrgName = 'Eyekon Creator';
              if (populatedIdentity?.organizationId && (populatedIdentity.organizationId as any)?.name) {
                creatorOrOrgName = (populatedIdentity.organizationId as any).name;
              } else if (populatedIdentity?.creatorId && (populatedIdentity.creatorId as any)?.name) {
                creatorOrOrgName = (populatedIdentity.creatorId as any).name;
              }

              const emailSent = await this.emailService.sendIdentityClaimedEmail({
                to: user.email,
                userName: user.name || 'User',
                identityName: identity.name,
                identityImage: identity.imageUrl || '',
                identityDescription: identity.description || '',
                organizationName: creatorOrOrgName,
                transactionHash: eventData.transactionHash,
              });

              if (emailSent) {
                this.logger.log(`[IdentityClaim] SUCCESS: Email sent to ${user.email}`);
              } else {
                this.logger.error(`[IdentityClaim] FAILED: Email NOT sent to ${user.email} - sendIdentityClaimedEmail returned false`);
              }
            } catch (emailError) {
              this.logger.error(
                `[IdentityClaim] FAILED: Email error - ${emailError.message}`,
                emailError.stack,
              );
              // Don't fail the sync if email fails
            }
          } else {
            this.logger.warn(`[IdentityClaim] User ${user._id} has no email address - skipping email notification`);
          }
        }

        // Create activity entry
        await this.activityService.create({
          type: 'identity_claimed',
          actorAddress: normalizedClaimer,
          identityId: identity._id.toString(),
          title: 'Identity Claimed',
          description: `Identity "${identity.name}" was claimed`,
          metadata: {
            blockchainIdentityId: eventData.identityId,
            claimer: normalizedClaimer,
            tokenId: eventData.tokenId,
            pricePaid: eventData.pricePaid,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });
        this.logger.log(`[IdentityClaim] Activity entry created`);

        // Record transaction for claim (for transaction history)
        try {
          this.logger.log(`[IdentityClaim] Creating transaction record with fromUserId=${user?._id?.toString() || 'undefined'}, fromAddress=${normalizedClaimer}`);
          await this.transactionsService.create({
            type: eventData.pricePaid !== '0' ? 'identity_purchase' : 'identity_claim',
            status: 'confirmed',
            fromAddress: normalizedClaimer, // Use normalized (lowercase) address
            toAddress: this.configService.get<string>('IDENTITY_NFT_ADDRESS')!,
            amount: eventData.pricePaid,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
            gasUsed: '0', // Gas info not available from event
            gasPriceWei: '0', // Gas info not available from event
            identityId: identity._id.toString(),
            fromUserId: user?._id?.toString(), // Link transaction to user if found
            metadata: {
              identityName: identity.name,
              tokenId: eventData.tokenId,
              blockchainIdentityId: eventData.identityId,
              claimer: normalizedClaimer,
            },
          });
          this.logger.log(
            `[IdentityClaim] SUCCESS: Transaction recorded (hash: ${eventData.transactionHash}, fromUserId: ${user?._id?.toString() || 'none'})`,
          );
        } catch (txError) {
          // Transaction might already exist (duplicate event), log but don't fail
          if (txError.code === 11000) {
            this.logger.log(
              `[IdentityClaim] Transaction already exists for ${eventData.transactionHash} (duplicate event)`,
            );
          } else {
            this.logger.error(
              `[IdentityClaim] FAILED: Transaction creation error - ${txError.message}`,
              txError.stack,
            );
          }
        }
      } else {
        this.logger.error(
          `[IdentityClaim] FAILED: Identity not found for blockchain ID ${eventData.identityId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `[IdentityClaim] CRITICAL ERROR: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('IDENTITY_NFT_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`[IdentityClaim] Event processing completed for txHash: ${eventData.transactionHash}`);
  }

  /**
   * Handle IdentityActiveStatusChanged event
   */
  private async handleIdentityActiveStatusChanged(eventData: {
    identityId: string;
    isActive: boolean;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing IdentityActiveStatusChanged event: identityId=${eventData.identityId}, isActive=${eventData.isActive}`,
    );

    try {
      // Find identity by blockchain identity ID
      const identity = await this.identitiesService['identityModel']
        .findOne({ blockchainIdentityId: eventData.identityId })
        .exec();

      if (identity) {
        // Update isActive status from blockchain (SOURCE OF TRUTH)
        identity.isActive = eventData.isActive;
        await identity.save();

        this.logger.log(
          `Identity ${identity._id} active status updated to ${eventData.isActive}`,
        );

        // Invalidate identity cache
        await this.identitiesService.invalidateIdentityCache(identity._id.toString());

        // Create activity entry
        await this.activityService.create({
          type: 'identity_updated',
          identityId: identity._id.toString(),
          title: 'Identity Status Changed',
          description: `Identity "${identity.name}" is now ${eventData.isActive ? 'active' : 'inactive'}`,
          metadata: {
            blockchainIdentityId: eventData.identityId,
            isActive: eventData.isActive,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });
      } else {
        this.logger.warn(
          `Identity not found for blockchain identity ID ${eventData.identityId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error updating identity active status: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('IDENTITY_NFT_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`IdentityActiveStatusChanged event processed successfully`);
  }

  /**
   * Handle MemberAdded event
   */
  private async handleMemberAdded(eventData: {
    blockchainOrgId: string;
    member: string;
    role: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing MemberAdded event: orgId=${eventData.blockchainOrgId}, member=${eventData.member}, role=${eventData.role}`,
    );

    try {
      // Find organization by blockchain org ID using service method (with caching)
      const organization = await this.organizationsService.findByBlockchainOrgId(
        eventData.blockchainOrgId,
      );

      if (organization) {
        // Map blockchain role to database role
        const roleMap: Record<string, string> = {
          [await this.web3Service.getAccessControlContract().ORG_ADMIN_ROLE()]: 'admin',
          [await this.web3Service.getAccessControlContract().ORG_MEMBER_ROLE()]: 'member',
        };
        const dbRole = roleMap[eventData.role] || 'member';

        // Find user by wallet address using service method (with caching)
        const user = await this.identitiesService.findUserByWalletAddress(
          eventData.member,
        );

        if (user) {
          // FIXED: Add member directly to database WITHOUT creating blockchain transaction
          // Event handlers should ONLY sync blockchain state to database, not create new transactions
          try {
            // IDEMPOTENCY: Check if member already exists
            const existingMember = await this.memberModel.findOne({
              organizationId: organization._id,
              userId: user._id,
            }).exec();

            if (existingMember) {
              this.logger.log(
                `Member ${eventData.member} already exists in organization ${organization._id}, skipping`,
              );
              return;
            }

            // Add member directly to database (NO blockchain call)
            const member = new this.memberModel({
              organizationId: organization._id,
              userId: user._id,
              role: dbRole,
              addedBy: organization.ownerUserId,
            });

            await member.save();

            this.logger.log(
              `Member ${eventData.member} added to organization ${organization._id} with role ${dbRole}`,
            );

            // CACHE INVALIDATION: Invalidate membership cache for the new member
            try {
              await this.organizationsService.invalidateMembershipCache(
                organization._id.toString()
              );

              this.logger.log(
                `Membership cache invalidated for organization ${organization._id}`,
              );
            } catch (cacheError) {
              this.logger.warn(
                `Failed to invalidate membership cache: ${cacheError.message}`,
              );
              // Don't fail the entire handler if cache invalidation fails
            }

            // Create notification for new member
            await this.notificationsService.create({
              userId: user._id.toString(),
              type: 'info',
              title: 'Added to Organization',
              message: `You have been added to ${organization.name} as ${dbRole}`,
              relatedEntityType: 'organization',
              relatedEntityId: organization._id.toString(),
            });

            // Create activity entry
            await this.activityService.create({
              type: 'organization_updated',
              actorAddress: eventData.member,
              title: 'Member Added to Organization',
              description: `${eventData.member} added to ${organization.name} as ${dbRole}`,
              metadata: {
                blockchainOrgId: eventData.blockchainOrgId,
                member: eventData.member,
                role: dbRole,
                transactionHash: eventData.transactionHash,
                blockNumber: eventData.blockNumber,
              },
              isPublic: false,
            });
          } catch (error) {
            this.logger.warn(
              `Could not add member: ${error.message}`,
            );
          }
        } else {
          this.logger.warn(
            `User not found for wallet address ${eventData.member}`,
          );
        }
      } else {
        this.logger.warn(
          `Organization not found for blockchain org ID ${eventData.blockchainOrgId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error adding organization member: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('ACCESS_CONTROL_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`MemberAdded event processed successfully`);
  }

  /**
   * Handle MemberRemoved event
   */
  private async handleMemberRemoved(eventData: {
    blockchainOrgId: string;
    member: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing MemberRemoved event: orgId=${eventData.blockchainOrgId}, member=${eventData.member}`,
    );

    try {
      // Find organization by blockchain org ID
      const organization = await this.organizationsService.findByBlockchainOrgId(
        eventData.blockchainOrgId,
      );

      if (organization) {
        // Find user by wallet address using service method (with caching)
        const user = await this.identitiesService.findUserByWalletAddress(
          eventData.member,
        );

        if (user) {
          // Remove member from organization using the organizations service
          try {
            await this.organizationsService.removeMemberFromDatabase(
              organization._id.toString(),
              user._id.toString(),
            );

            this.logger.log(
              `Member ${eventData.member} removed from organization ${organization._id}`,
            );

            // CACHE INVALIDATION: Invalidate membership cache for the removed member
            try {
              await this.organizationsService.invalidateMembershipCache(
                organization._id.toString()
              );

              this.logger.log(
                `Membership cache invalidated for organization ${organization._id}`,
              );
            } catch (cacheError) {
              this.logger.warn(
                `Failed to invalidate membership cache: ${cacheError.message}`,
              );
              // Don't fail the entire handler if cache invalidation fails
            }

            // Create notification for removed member
            await this.notificationsService.create({
              userId: user._id.toString(),
              type: 'warning',
              title: 'Removed from Organization',
              message: `You have been removed from ${organization.name}`,
              relatedEntityType: 'organization',
              relatedEntityId: organization._id.toString(),
            });

            // Create activity entry
            await this.activityService.create({
              type: 'organization_updated',
              actorAddress: eventData.member,
              title: 'Member Removed from Organization',
              description: `${eventData.member} removed from ${organization.name}`,
              isPublic: false,
            });
          } catch (error) {
            this.logger.warn(
              `Could not remove member: ${error.message}`,
            );
          }
        } else {
          this.logger.log(
            `Member ${eventData.member} not found in organization ${organization._id}`,
          );
        }
      } else {
        this.logger.warn(
          `Organization not found for blockchain org ID ${eventData.blockchainOrgId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error removing organization member: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('ACCESS_CONTROL_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`MemberRemoved event processed successfully`);
  }

  /**
   * Handle MemberRoleUpdated event
   */
  private async handleMemberRoleUpdated(eventData: {
    blockchainOrgId: string;
    member: string;
    newRole: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing MemberRoleUpdated event: orgId=${eventData.blockchainOrgId}, member=${eventData.member}, newRole=${eventData.newRole}`,
    );

    try {
      // Find organization by blockchain org ID using service method (with caching)
      const organization = await this.organizationsService.findByBlockchainOrgId(
        eventData.blockchainOrgId,
      );

      if (organization) {
        // Map blockchain role to database role
        const roleMap: Record<string, string> = {
          [await this.web3Service.getAccessControlContract().ORG_ADMIN_ROLE()]: 'admin',
          [await this.web3Service.getAccessControlContract().ORG_MEMBER_ROLE()]: 'member',
        };
        const dbRole = roleMap[eventData.newRole] || 'member';

        // Find user by wallet address using service method (with caching)
        const user = await this.identitiesService.findUserByWalletAddress(
          eventData.member,
        );

        if (user) {
          // FIXED: Update role directly in database WITHOUT creating blockchain transaction
          // Event handlers should ONLY sync blockchain state to database, not create new transactions
          try {
            // Find member in database
            const member = await this.memberModel.findOne({
              organizationId: organization._id,
              userId: user._id,
            }).exec();

            if (!member) {
              this.logger.warn(
                `Member ${eventData.member} not found in organization ${organization._id}`,
              );
              return;
            }

            // IDEMPOTENCY: Check if role is already updated
            if (member.role === dbRole) {
              this.logger.log(
                `Member ${eventData.member} already has role ${dbRole} in organization ${organization._id}, skipping`,
              );
              return;
            }

            // Update role directly in database (NO blockchain call)
            const oldRole = member.role;
            member.role = dbRole;
            await member.save();

            this.logger.log(
              `Member ${eventData.member} role updated from ${oldRole} to ${dbRole} in organization ${organization._id}`,
            );

            // CACHE INVALIDATION: Invalidate membership cache for the member with updated role
            try {
              await this.organizationsService.invalidateMembershipCache(
                organization._id.toString()
              );

              this.logger.log(
                `Membership cache invalidated for organization ${organization._id}`,
              );
            } catch (cacheError) {
              this.logger.warn(
                `Failed to invalidate membership cache: ${cacheError.message}`,
              );
              // Don't fail the entire handler if cache invalidation fails
            }

            // Create notification for member
            await this.notificationsService.create({
              userId: user._id.toString(),
              type: 'info',
              title: 'Organization Role Updated',
              message: `Your role in ${organization.name} has been updated to ${dbRole}`,
              relatedEntityType: 'organization',
              relatedEntityId: organization._id.toString(),
            });

            // Create activity entry
            await this.activityService.create({
              type: 'organization_updated',
              actorAddress: eventData.member,
              title: 'Member Role Updated',
              description: `${eventData.member} role updated to ${dbRole} in ${organization.name}`,
              metadata: {
                blockchainOrgId: eventData.blockchainOrgId,
                member: eventData.member,
                oldRole: oldRole,
                newRole: dbRole,
                transactionHash: eventData.transactionHash,
                blockNumber: eventData.blockNumber,
              },
              isPublic: false,
            });
          } catch (error) {
            this.logger.warn(
              `Could not update member role: ${error.message}`,
            );
          }
        } else {
          this.logger.warn(
            `User not found for wallet address ${eventData.member}`,
          );
        }
      } else {
        this.logger.warn(
          `Organization not found for blockchain org ID ${eventData.blockchainOrgId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error updating member role: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('ACCESS_CONTROL_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`MemberRoleUpdated event processed successfully`);
  }

  /**
   * Handle OwnershipTransferred event
   */
  private async handleOwnershipTransferred(eventData: {
    blockchainOrgId: string;
    oldOwner: string;
    newOwner: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing OwnershipTransferred event: orgId=${eventData.blockchainOrgId}, oldOwner=${eventData.oldOwner}, newOwner=${eventData.newOwner}`,
    );

    try {
      // Find organization by blockchain org ID using service method (with caching)
      const organization = await this.organizationsService.findByBlockchainOrgId(
        eventData.blockchainOrgId,
      );

      if (!organization) {
        this.logger.warn(
          `Organization not found for blockchain org ID ${eventData.blockchainOrgId}`,
        );
        return;
      }

      // Find new owner by wallet address using service method (with caching)
      const newOwner = await this.identitiesService.findUserByWalletAddress(
        eventData.newOwner,
      );

      if (!newOwner) {
        this.logger.warn(
          `New owner ${eventData.newOwner} not found in database`,
        );
        return;
      }

      // Find old owner by wallet address (for notifications)
      const oldOwner = await this.identitiesService.findUserByWalletAddress(
        eventData.oldOwner,
      );

      // Update database using the organizations service
      try {
        await this.organizationsService.transferOwnershipInDatabase(
          organization._id.toString(),
          newOwner._id.toString(),
        );

        this.logger.log(
          `Ownership transferred from ${eventData.oldOwner} to ${eventData.newOwner} for organization ${organization._id}`,
        );

        // CACHE INVALIDATION: Invalidate membership cache for the organization
        try {
          await this.organizationsService.invalidateMembershipCache(
            organization._id.toString()
          );

          this.logger.log(
            `Membership cache invalidated for organization ${organization._id}`,
          );
        } catch (cacheError) {
          this.logger.warn(
            `Failed to invalidate membership cache: ${cacheError.message}`,
          );
          // Don't fail the entire handler if cache invalidation fails
        }

        // Create notification for new owner
        await this.notificationsService.create({
          userId: newOwner._id.toString(),
          type: 'success',
          title: 'Organization Ownership Transferred',
          message: `You are now the owner of ${organization.name}`,
          relatedEntityType: 'organization',
          relatedEntityId: organization._id.toString(),
        });

        // Create notification for old owner (if found in database)
        if (oldOwner) {
          await this.notificationsService.create({
            userId: oldOwner._id.toString(),
            type: 'info',
            title: 'Organization Ownership Transferred',
            message: `Ownership of ${organization.name} has been transferred to ${eventData.newOwner}`,
            relatedEntityType: 'organization',
            relatedEntityId: organization._id.toString(),
          });
        }

        // Create activity entry
        await this.activityService.create({
          type: 'organization_updated',
          actorAddress: eventData.oldOwner,
          title: 'Organization Ownership Transferred',
          description: `Ownership of ${organization.name} transferred from ${eventData.oldOwner} to ${eventData.newOwner}`,
          metadata: {
            blockchainOrgId: eventData.blockchainOrgId,
            oldOwner: eventData.oldOwner,
            newOwner: eventData.newOwner,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: false,
        });
      } catch (error) {
        this.logger.error(
          `Failed to transfer ownership in database: ${error.message}`,
          error.stack,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error processing OwnershipTransferred event: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('ACCESS_CONTROL_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`OwnershipTransferred event processed successfully`);
  }

  /**
   * Handle TimelineCreated event
   */
  private async handleTimelineCreated(eventData: {
    timelineId: string;
    organizationId: string;
    name: string;
    totalChapters: string;
    holderDiscount: string;
    creator: string;
    createdAt: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing TimelineCreated event: timelineId=${eventData.timelineId}, name=${eventData.name}`,
    );

    try {
      // Find timeline by name and organization with pending blockchain creation
      const organization = await this.organizationsService.findByBlockchainOrgId(
        eventData.organizationId,
      );

      if (!organization) {
        this.logger.warn(
          `Organization not found for blockchain org ID ${eventData.organizationId}`,
        );
        return;
      }

      const timeline = await this.timelinesService['timelineModel']
        .findOne({
          name: eventData.name,
          organizationId: organization._id,
          blockchainSyncStatus: { $in: ['not_created', 'pending'] },
        })
        .sort({ createdAt: -1 })
        .exec();

      if (timeline) {
        // Update timeline with blockchain data
        timeline.blockchainTimelineId = eventData.timelineId;
        timeline.blockchainCreatedAt = new Date(parseInt(eventData.createdAt) * 1000);
        timeline.blockchainSyncStatus = 'synced';
        timeline.blockchainSyncError = undefined;

        // Update fields from blockchain (blockchain is source of truth)
        timeline.totalChapters = parseInt(eventData.totalChapters);
        timeline.holderDiscount = parseInt(eventData.holderDiscount) || undefined;

        await timeline.save();

        this.logger.log(
          `Timeline ${timeline._id} synced with blockchain ID ${eventData.timelineId}`,
        );

        // Create activity entry
        await this.activityService.create({
          type: 'timeline_created',
          actorAddress: eventData.creator,
          title: 'Timeline Created on Blockchain',
          description: `Timeline "${timeline.name}" was created on blockchain`,
          metadata: {
            blockchainTimelineId: eventData.timelineId,
            organizationId: eventData.organizationId,
            creator: eventData.creator,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });
      } else {
        this.logger.warn(
          `Timeline not found for name ${eventData.name}, blockchain ID ${eventData.timelineId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error syncing timeline creation: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('TIMELINE_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`TimelineCreated event processed successfully`);
  }

  /**
   * Handle ChapterAdded event
   */
  private async handleChapterAdded(eventData: {
    timelineId: string;
    chapterNumber: string;
    identityId: string;
    requiresPrevious: boolean;
    addedAt: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing ChapterAdded event: timelineId=${eventData.timelineId}, chapterNumber=${eventData.chapterNumber}`,
    );

    try {
      // Find timeline by blockchain timeline ID
      const timeline = await this.timelinesService['timelineModel']
        .findOne({ blockchainTimelineId: eventData.timelineId })
        .exec();

      if (timeline) {
        // Find identity by blockchain identity ID
        const identity = await this.identitiesService['identityModel']
          .findOne({ blockchainIdentityId: eventData.identityId })
          .exec();

        if (identity) {
          // Update identity to link to timeline
          identity.timelineId = timeline._id;
          identity.chapterNumber = parseInt(eventData.chapterNumber);
          identity.requiresPreviousChapter = eventData.requiresPrevious;
          await identity.save();

          this.logger.log(
            `Chapter ${eventData.chapterNumber} added to timeline ${timeline._id}`,
          );

          // Create activity entry
          await this.activityService.create({
            type: 'timeline_updated',
            title: 'Chapter Added to Timeline',
            description: `Chapter ${eventData.chapterNumber} added to timeline "${timeline.name}"`,
            metadata: {
              blockchainTimelineId: eventData.timelineId,
              chapterNumber: eventData.chapterNumber,
              identityId: eventData.identityId,
              transactionHash: eventData.transactionHash,
              blockNumber: eventData.blockNumber,
            },
            isPublic: true,
          });
        } else {
          this.logger.warn(
            `Identity not found for blockchain ID ${eventData.identityId}`,
          );
        }
      } else {
        this.logger.warn(
          `Timeline not found for blockchain ID ${eventData.timelineId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error processing chapter added: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('TIMELINE_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`ChapterAdded event processed successfully`);
  }

  /**
   * Handle ChapterCompleted event
   */
  private async handleChapterCompleted(eventData: {
    timelineId: string;
    chapterNumber: string;
    user: string;
    completedAt: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing ChapterCompleted event: timelineId=${eventData.timelineId}, user=${eventData.user}`,
    );

    try {
      // Find timeline by blockchain timeline ID
      const timeline = await this.timelinesService['timelineModel']
        .findOne({ blockchainTimelineId: eventData.timelineId })
        .exec();

      if (timeline) {
        // Create activity entry
        await this.activityService.create({
          type: 'chapter_completed',
          actorAddress: eventData.user,
          title: 'Chapter Completed',
          description: `Chapter ${eventData.chapterNumber} of "${timeline.name}" completed`,
          metadata: {
            blockchainTimelineId: eventData.timelineId,
            chapterNumber: eventData.chapterNumber,
            user: eventData.user,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });

        this.logger.log(
          `Chapter ${eventData.chapterNumber} completed by ${eventData.user}`,
        );
      } else {
        this.logger.warn(
          `Timeline not found for blockchain ID ${eventData.timelineId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error processing chapter completed: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('TIMELINE_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`ChapterCompleted event processed successfully`);
  }

  /**
   * Handle TimelineCompleted event
   */
  private async handleTimelineCompleted(eventData: {
    timelineId: string;
    user: string;
    completedAt: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing TimelineCompleted event: timelineId=${eventData.timelineId}, user=${eventData.user}`,
    );

    try {
      // Find timeline by blockchain timeline ID
      const timeline = await this.timelinesService['timelineModel']
        .findOne({ blockchainTimelineId: eventData.timelineId })
        .exec();

      if (timeline) {
        // Update timeline stats
        timeline.totalHolders = (timeline.totalHolders || 0) + 1;
        await timeline.save();

        // Create activity entry
        await this.activityService.create({
          type: 'timeline_completed',
          actorAddress: eventData.user,
          title: 'Timeline Completed',
          description: `Timeline "${timeline.name}" completed`,
          metadata: {
            blockchainTimelineId: eventData.timelineId,
            user: eventData.user,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });

        // Find user by wallet address for notification
        const user = await this.organizationsService['userModel']
          .findOne({
            'walletAddresses.address': eventData.user.toLowerCase(),
          })
          .exec();

        if (user) {
          // Create notification for user
          await this.notificationsService.create({
            userId: user._id.toString(),
            type: 'success',
            title: 'Timeline Completed!',
            message: `Congratulations! You have completed the "${timeline.name}" timeline`,
            relatedEntityType: 'timeline',
            relatedEntityId: timeline._id.toString(),
          });

          this.logger.log(`Timeline completion notification sent to user ${user._id}`);
        }

        this.logger.log(
          `Timeline ${timeline._id} completed by ${eventData.user}`,
        );
      } else {
        this.logger.warn(
          `Timeline not found for blockchain ID ${eventData.timelineId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error processing timeline completed: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('TIMELINE_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`TimelineCompleted event processed successfully`);
  }

  /**
   * Handle TimelineUpdated event
   */
  private async handleTimelineUpdated(eventData: {
    timelineId: string;
    name: string;
    description: string;
    holderDiscount: string;
    isActive: boolean;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing TimelineUpdated event: timelineId=${eventData.timelineId}`,
    );

    try {
      // Find timeline by blockchain timeline ID
      const timeline = await this.timelinesService['timelineModel']
        .findOne({ blockchainTimelineId: eventData.timelineId })
        .exec();

      if (timeline) {
        // Update timeline with blockchain data (blockchain is source of truth)
        timeline.name = eventData.name;
        timeline.description = eventData.description;
        timeline.holderDiscount = parseInt(eventData.holderDiscount) || undefined;
        await timeline.save();

        this.logger.log(
          `Timeline ${timeline._id} updated from blockchain`,
        );

        // Create activity entry
        await this.activityService.create({
          type: 'timeline_updated',
          title: 'Timeline Updated',
          description: `Timeline "${timeline.name}" was updated`,
          metadata: {
            blockchainTimelineId: eventData.timelineId,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });
      } else {
        this.logger.warn(
          `Timeline not found for blockchain ID ${eventData.timelineId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error processing timeline updated: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('TIMELINE_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`TimelineUpdated event processed successfully`);
  }

  /**
   * Handle RoyaltyConfigured event
   */
  private async handleRoyaltyConfigured(eventData: {
    identityId: string;
    royaltyPercentage: string;
    splitCount: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing RoyaltyConfigured event: identityId=${eventData.identityId}, royaltyPercentage=${eventData.royaltyPercentage}%`,
    );

    try {
      // Find identity by blockchain identity ID
      const identity = await this.identitiesService['identityModel']
        .findOne({ blockchainIdentityId: eventData.identityId })
        .exec();

      if (identity) {
        // Create activity entry
        await this.activityService.create({
          type: 'identity_updated',
          identityId: identity._id.toString(),
          title: 'Royalty Configured',
          description: `Royalty configured for identity "${identity.name}" at ${eventData.royaltyPercentage} basis points with ${eventData.splitCount} recipients`,
          metadata: {
            blockchainIdentityId: eventData.identityId,
            royaltyPercentage: eventData.royaltyPercentage,
            splitCount: eventData.splitCount,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: false,
        });

        this.logger.log(
          `Royalty configured for identity ${identity._id}`,
        );
      } else {
        this.logger.warn(
          `Identity not found for blockchain ID ${eventData.identityId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error processing royalty configured: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('PAYMENT_SPLITTER_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`RoyaltyConfigured event processed successfully`);
  }

  /**
   * Handle PaymentReceived event
   */
  private async handlePaymentReceived(eventData: {
    identityId: string;
    payer: string;
    amount: string;
    isPrimarySale: boolean;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing PaymentReceived event: identityId=${eventData.identityId}, amount=${eventData.amount}, isPrimarySale=${eventData.isPrimarySale}`,
    );

    try {
      // Find identity by blockchain identity ID
      const identity = await this.identitiesService['identityModel']
        .findOne({ blockchainIdentityId: eventData.identityId })
        .exec();

      if (identity) {
        // Record transaction
        await this.transactionsService.create({
          type: eventData.isPrimarySale ? 'identity_purchase' : 'royalty_payment',
          status: 'confirmed',
          fromAddress: eventData.payer,
          toAddress: this.configService.get<string>('PAYMENT_SPLITTER_ADDRESS')!,
          amount: eventData.amount,
          transactionHash: eventData.transactionHash,
          blockNumber: eventData.blockNumber,
          gasUsed: '0', // Gas info not available from event
          gasPriceWei: '0', // Gas info not available from event
          identityId: identity._id.toString(),
          metadata: {
            identityId: eventData.identityId,
            isPrimarySale: eventData.isPrimarySale,
          },
        });

        // Create activity entry
        await this.activityService.create({
          type: eventData.isPrimarySale ? 'identity_purchased' : 'royalty_received',
          actorAddress: eventData.payer,
          identityId: identity._id.toString(),
          title: eventData.isPrimarySale ? 'Identity Purchased' : 'Royalty Received',
          description: `Payment of ${eventData.amount} wei received for identity "${identity.name}"`,
          metadata: {
            blockchainIdentityId: eventData.identityId,
            payer: eventData.payer,
            amount: eventData.amount,
            isPrimarySale: eventData.isPrimarySale,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: true,
        });

        this.logger.log(
          `Payment received for identity ${identity._id}: ${eventData.amount} wei`,
        );
      } else {
        this.logger.warn(
          `Identity not found for blockchain ID ${eventData.identityId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error processing payment received: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('PAYMENT_SPLITTER_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`PaymentReceived event processed successfully`);
  }

  /**
   * Handle PaymentSplit event
   */
  private async handlePaymentSplit(eventData: {
    identityId: string;
    recipient: string;
    amount: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing PaymentSplit event: identityId=${eventData.identityId}, recipient=${eventData.recipient}, amount=${eventData.amount}`,
    );

    try {
      // Find identity by blockchain identity ID
      const identity = await this.identitiesService['identityModel']
        .findOne({ blockchainIdentityId: eventData.identityId })
        .exec();

      if (identity) {
        // Create activity entry
        await this.activityService.create({
          type: 'payment_split',
          actorAddress: eventData.recipient,
          identityId: identity._id.toString(),
          title: 'Payment Split',
          description: `${eventData.amount} wei allocated to ${eventData.recipient} for identity "${identity.name}"`,
          metadata: {
            blockchainIdentityId: eventData.identityId,
            recipient: eventData.recipient,
            amount: eventData.amount,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: false,
        });

        this.logger.log(
          `Payment split recorded for identity ${identity._id}: ${eventData.amount} wei to ${eventData.recipient}`,
        );
      } else {
        this.logger.warn(
          `Identity not found for blockchain ID ${eventData.identityId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error processing payment split: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('PAYMENT_SPLITTER_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`PaymentSplit event processed successfully`);
  }

  /**
   * Handle Withdrawal event
   */
  private async handleWithdrawal(eventData: {
    recipient: string;
    amount: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing Withdrawal event: recipient=${eventData.recipient}, amount=${eventData.amount}`,
    );

    try {
      // Find user by wallet address
      const user = await this.organizationsService['userModel']
        .findOne({
          'walletAddresses.address': eventData.recipient.toLowerCase(),
        })
        .exec();

      if (user) {
        // Create notification for user
        await this.notificationsService.create({
          userId: user._id.toString(),
          type: 'success',
          title: 'Withdrawal Successful',
          message: `You have successfully withdrawn ${eventData.amount} wei from your earnings`,
          metadata: {
            recipient: eventData.recipient,
            amount: eventData.amount,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
        });

        this.logger.log(`Withdrawal notification sent to user ${user._id}`);
      }

      // Create activity entry
      await this.activityService.create({
        type: 'withdrawal',
        actorAddress: eventData.recipient,
        title: 'Earnings Withdrawn',
        description: `${eventData.amount} wei withdrawn by ${eventData.recipient}`,
        metadata: {
          recipient: eventData.recipient,
          amount: eventData.amount,
          transactionHash: eventData.transactionHash,
          blockNumber: eventData.blockNumber,
        },
        isPublic: false,
      });

      this.logger.log(
        `Withdrawal processed: ${eventData.amount} wei to ${eventData.recipient}`,
      );
    } catch (error) {
      this.logger.error(
        `Error processing withdrawal: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('PAYMENT_SPLITTER_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`Withdrawal event processed successfully`);
  }

  /**
   * Handle RoyaltyUpdated event
   */
  private async handleRoyaltyUpdated(eventData: {
    identityId: string;
    newRoyaltyPercentage: string;
    transactionHash: string;
    blockNumber: number;
  }): Promise<void> {
    this.logger.log(
      `Processing RoyaltyUpdated event: identityId=${eventData.identityId}, newRoyaltyPercentage=${eventData.newRoyaltyPercentage}%`,
    );

    try {
      // Find identity by blockchain identity ID
      const identity = await this.identitiesService['identityModel']
        .findOne({ blockchainIdentityId: eventData.identityId })
        .exec();

      if (identity) {
        // Create activity entry
        await this.activityService.create({
          type: 'identity_updated',
          identityId: identity._id.toString(),
          title: 'Royalty Updated',
          description: `Royalty percentage updated to ${eventData.newRoyaltyPercentage} basis points for identity "${identity.name}"`,
          metadata: {
            blockchainIdentityId: eventData.identityId,
            newRoyaltyPercentage: eventData.newRoyaltyPercentage,
            transactionHash: eventData.transactionHash,
            blockNumber: eventData.blockNumber,
          },
          isPublic: false,
        });

        this.logger.log(
          `Royalty updated for identity ${identity._id}`,
        );
      } else {
        this.logger.warn(
          `Identity not found for blockchain ID ${eventData.identityId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error processing royalty updated: ${error.message}`,
        error.stack,
      );
    }

    // Update sync state
    await this.updateSyncState(
      this.configService.get<string>('PAYMENT_SPLITTER_ADDRESS')!,
      eventData.blockNumber,
    );

    this.logger.log(`RoyaltyUpdated event processed successfully`);
  }

  /**
   * Update sync state for a contract after processing an event.
   * Increments totalEventsSynced by the provided eventCount (default 1).
   * Clears any prior error state so the contract is marked healthy again.
   */
  private async updateSyncState(
    contractAddress: string,
    blockNumber: number,
    eventCount: number = 1,
  ): Promise<void> {
    await this.blockchainSyncModel.findOneAndUpdate(
      { contractAddress },
      {
        $set: {
          lastSyncedBlock: blockNumber,
          lastSyncedAt: new Date(),
          status: 'active',
          // Clear error fields on successful sync
          lastError: null,
          lastErrorAt: null,
        },
        $inc: {
          totalEventsSynced: eventCount,
        },
      },
    );
  }

  /**
   * Get sync state for a contract
   */
  async getSyncState(contractAddress: string): Promise<BlockchainSync | null> {
    return this.blockchainSyncModel.findOne({ contractAddress }).exec();
  }

  /**
   * Get last synced block for a contract
   */
  async getLastSyncedBlock(contractAddress: string): Promise<number> {
    const syncState = await this.getSyncState(contractAddress);
    return syncState?.lastSyncedBlock || 0;
  }

  /**
   * Set last synced block for a contract
   */
  async setLastSyncedBlock(
    contractAddress: string,
    blockNumber: number,
  ): Promise<void> {
    await this.blockchainSyncModel.findOneAndUpdate(
      { contractAddress },
      {
        $set: {
          lastSyncedBlock: blockNumber,
          lastSyncedAt: new Date(),
          errorCount: 0, // Reset error count on successful sync
        },
      },
    );
  }

  /**
   * Get all sync states
   */
  async getAllSyncStates(): Promise<BlockchainSync[]> {
    return this.blockchainSyncModel.find().exec();
  }

  /**
   * Sync historical events from a contract
   * Processes events in batches of 1000 blocks
   */
  async syncHistoricalEvents(
    contractAddress: string,
    fromBlock?: number,
    toBlock?: number,
  ): Promise<{ eventsSynced: number; blocksProcessed: number }> {
    // Early exit: circuit breaker is open – no point in starting any RPC work.
    // The breaker will self-recover via its resetTimeout; retrying here only
    // drives log noise and blocks the slot from recovering.
    if (this.web3Service.isCircuitBreakerOpen()) {
      this.logger.debug(
        `[${contractAddress}] Skipping sync – circuit breaker is open`,
      );
      return { eventsSynced: 0, blocksProcessed: 0 };
    }

    const syncState = await this.getSyncState(contractAddress);
    if (!syncState) {
      throw new Error(`Sync state not found for contract ${contractAddress}`);
    }

    // Determine block range
    const startBlock = fromBlock ?? syncState.lastSyncedBlock + 1;
    const currentBlock = await this.web3Service.getBlockNumber();
    const endBlock = toBlock ?? currentBlock;

    if (startBlock > endBlock) {
      // Contract is fully up-to-date. Log at DEBUG only to avoid spam.
      this.logger.debug(
        `${syncState.contractType} up-to-date at block ${syncState.lastSyncedBlock}`,
      );
      return { eventsSynced: 0, blocksProcessed: 0 };
    }

    // SAFETY: Prevent massive historical back-fills that hammer the RPC.
    // If the contract is more than 100 blocks behind, fast-forward to the
    // current block and skip historical events. Historical data from before
    // deployment does not need to be replayed.
    const blocksBehind = endBlock - startBlock + 1;
    if (blocksBehind > 100) {
      this.logger.warn(
        `${syncState.contractType} is ${blocksBehind} blocks behind – fast-forwarding to block ${currentBlock} to prevent rate limiting`,
      );
      await this.setLastSyncedBlock(contractAddress, currentBlock);
      return { eventsSynced: 0, blocksProcessed: 0 };
    }

    // Log when starting a sync with new blocks
    this.logger.log(
      `Syncing ${syncState.contractType}: blocks ${startBlock}-${endBlock} (${blocksBehind} blocks)`,
    );

    // Batch size for Alchemy Free Tier - reduced to minimize rate limiting
    // Free tier limit: 10 block range for eth_getLogs
    // Reduced from 10 to 5 blocks to further reduce API load
    const batchSize = 5;
    let totalEventsSynced = 0;
    let blocksProcessed = 0;

    // Process in batches with minimal delay to avoid rate limiting
    for (
      let batchStart = startBlock;
      batchStart <= endBlock;
      batchStart += batchSize
    ) {
      const batchEnd = Math.min(batchStart + batchSize - 1, endBlock);

      try {
        let eventCount = 0;

        // Sync events based on contract type
        if (syncState.contractType === 'IdentityNFT') {
          eventCount = await this.syncIdentityNFTEvents(
            batchStart,
            batchEnd,
          );
        } else if (syncState.contractType === 'CredentialRegistry') {
          eventCount = await this.syncCredentialRegistryEvents(
            batchStart,
            batchEnd,
          );
        } else if (syncState.contractType === 'AccessControl') {
          eventCount = await this.syncAccessControlEvents(
            batchStart,
            batchEnd,
          );
        } else if (syncState.contractType === 'Timeline') {
          eventCount = await this.syncTimelineEvents(
            batchStart,
            batchEnd,
          );
        } else if (syncState.contractType === 'PaymentSplitter') {
          eventCount = await this.syncPaymentSplitterEvents(
            batchStart,
            batchEnd,
          );
        }

        totalEventsSynced += eventCount;
        blocksProcessed += batchEnd - batchStart + 1;

        // Update sync state after each batch
        await this.setLastSyncedBlock(contractAddress, batchEnd);

        // Only log if events were found
        if (eventCount > 0) {
          this.logger.log(
            `${syncState.contractType}: ${eventCount} events synced (blocks ${batchStart}-${batchEnd})`,
          );
        }

        // Small delay between batches to avoid rate limiting
        // 5 block batches with 100ms delay = ~50 blocks/sec max
        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (error) {
        this.logger.error(
          `Error syncing batch ${batchStart}-${batchEnd}: ${error.message}`,
          error.stack,
        );

        // Check if this is a rate limit error (should auto-recover)
        const isRateLimitError =
          error.message?.includes('429') ||
          error.message?.includes('rate limit') ||
          error.message?.includes('compute units') ||
          error.message?.includes('too many requests');

        // Increment error count for backoff calculation
        const currentSync = await this.blockchainSyncModel.findOne({ contractAddress });
        const errorCount = (currentSync?.errorCount || 0) + 1;

        // Update sync state with error
        await this.blockchainSyncModel.findOneAndUpdate(
          { contractAddress },
          {
            $set: {
              status: 'error',
              lastError: error.message,
              lastErrorAt: new Date(),
              errorCount: errorCount,
            },
          },
        );

        if (isRateLimitError) {
          this.logger.warn(
            `Rate limit hit for ${syncState.contractType} - will auto-retry with backoff (attempt ${errorCount})`,
          );
        } else {
          this.logger.error(
            `Critical error for ${syncState.contractType} - will auto-retry with backoff (attempt ${errorCount})`,
          );
        }

        throw error;
      }
    }

    // Only log summary if events were synced
    if (totalEventsSynced > 0) {
      this.logger.log(
        `${syncState.contractType} sync complete: ${totalEventsSynced} events, ${blocksProcessed} blocks`,
      );
    }

    return { eventsSynced: totalEventsSynced, blocksProcessed };
  }

  /**
   * Sync IdentityNFT events for a block range
   */
  private async syncIdentityNFTEvents(
    fromBlock: number,
    toBlock: number,
  ): Promise<number> {
    const contract = this.web3Service.getIdentityContract();
    let eventCount = 0;

    // Query IdentityCreated events (MUST be processed first!)
    const createdEvents = await this.web3Service.getEvents(
      contract,
      'IdentityCreated',
      fromBlock,
      toBlock,
    );

    for (const event of createdEvents) {
      await this.handleIdentityCreated({
        identityId: event.args.identityId.toString(),
        creator: event.args.creator,
        metadataURI: event.args.metadataURI,
        maxSupply: event.args.maxSupply.toString(),
        price: event.args.price.toString(),
        isMultiEdition: event.args.isMultiEdition,
        requiredPreviousId: event.args.requiredPreviousId.toString(),
        holderDiscount: event.args.holderDiscount.toString(),
        createdAt: event.args.createdAt.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query IdentityMinted events
    const mintedEvents = await this.web3Service.getEvents(
      contract,
      'IdentityMinted',
      fromBlock,
      toBlock,
    );

    for (const event of mintedEvents) {
      await this.handleIdentityMinted({
        tokenId: event.args.tokenId.toString(),
        identityId: event.args.identityId.toString(),
        owner: event.args.owner,
        editionNumber: event.args.editionNumber.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query Transfer events
    const transferEvents = await this.web3Service.getEvents(
      contract,
      'Transfer',
      fromBlock,
      toBlock,
    );

    for (const event of transferEvents) {
      await this.handleIdentityTransferred({
        from: event.args.from,
        to: event.args.to,
        tokenId: event.args.tokenId.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query PriceUpdated events
    const priceUpdatedEvents = await this.web3Service.getEvents(
      contract,
      'PriceUpdated',
      fromBlock,
      toBlock,
    );

    for (const event of priceUpdatedEvents) {
      await this.handlePriceUpdated({
        identityId: event.args.identityId.toString(),
        newPrice: event.args.newPrice.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query SupplyLimitSet events
    const supplyLimitSetEvents = await this.web3Service.getEvents(
      contract,
      'SupplyLimitSet',
      fromBlock,
      toBlock,
    );

    for (const event of supplyLimitSetEvents) {
      await this.handleSupplyLimitSet({
        identityId: event.args.identityId.toString(),
        limit: event.args.limit.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query IdentityClaimed events - THIS IS CRITICAL for claim emails and transactions!
    const claimedEvents = await this.web3Service.getEvents(
      contract,
      'IdentityClaimed',
      fromBlock,
      toBlock,
    );

    for (const event of claimedEvents) {
      await this.handleIdentityClaimed({
        identityId: event.args.identityId.toString(),
        claimer: event.args.claimer,
        tokenId: event.args.tokenId.toString(),
        pricePaid: event.args.pricePaid.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query IdentityActiveStatusChanged events
    const activeStatusChangedEvents = await this.web3Service.getEvents(
      contract,
      'IdentityActiveStatusChanged',
      fromBlock,
      toBlock,
    );

    for (const event of activeStatusChangedEvents) {
      await this.handleIdentityActiveStatusChanged({
        identityId: event.args.identityId.toString(),
        isActive: event.args.isActive,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    return eventCount;
  }

  /**
   * Sync CredentialRegistry events for a block range
   */
  private async syncCredentialRegistryEvents(
    fromBlock: number,
    toBlock: number,
  ): Promise<number> {
    const contract = this.web3Service.getCredentialContract();
    let eventCount = 0;

    // Query CredentialIssued events
    const issuedEvents = await this.web3Service.getEvents(
      contract,
      'CredentialIssued',
      fromBlock,
      toBlock,
    );

    for (const event of issuedEvents) {
      await this.handleCredentialIssued({
        attestationId: event.args.attestationId,
        issuer: event.args.issuer,
        recipient: event.args.recipient,
        credentialHash: event.args.credentialHash,
        issuedAt: event.args.issuedAt.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query CredentialRevoked events
    const revokedEvents = await this.web3Service.getEvents(
      contract,
      'CredentialRevoked',
      fromBlock,
      toBlock,
    );

    for (const event of revokedEvents) {
      await this.handleCredentialRevoked({
        attestationId: event.args.attestationId,
        issuer: event.args.issuer,
        reason: event.args.reason,
        revokedAt: event.args.revokedAt.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query CredentialTransferred events
    const transferredEvents = await this.web3Service.getEvents(
      contract,
      'CredentialTransferred',
      fromBlock,
      toBlock,
    );

    for (const event of transferredEvents) {
      await this.handleCredentialTransferred({
        attestationId: event.args.attestationId,
        from: event.args.from,
        to: event.args.to,
        transferredAt: event.args.transferredAt.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    return eventCount;
  }

  /**
   * Sync AccessControl events for a block range
   */
  private async syncAccessControlEvents(
    fromBlock: number,
    toBlock: number,
  ): Promise<number> {
    const contract = this.web3Service.getAccessControlContract();
    let eventCount = 0;

    // Query OrganizationRegistered events
    const registeredEvents = await this.web3Service.getEvents(
      contract,
      'OrganizationRegistered',
      fromBlock,
      toBlock,
    );

    for (const event of registeredEvents) {
      await this.handleOrganizationRegistered({
        blockchainOrgId: event.args.orgId.toString(),
        owner: event.args.owner,
        name: event.args.name,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query MemberAdded events
    const memberAddedEvents = await this.web3Service.getEvents(
      contract,
      'MemberAdded',
      fromBlock,
      toBlock,
    );

    for (const event of memberAddedEvents) {
      await this.handleMemberAdded({
        blockchainOrgId: event.args.orgId.toString(),
        member: event.args.member,
        role: event.args.role,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query MemberRemoved events
    const memberRemovedEvents = await this.web3Service.getEvents(
      contract,
      'MemberRemoved',
      fromBlock,
      toBlock,
    );

    for (const event of memberRemovedEvents) {
      await this.handleMemberRemoved({
        blockchainOrgId: event.args.orgId.toString(),
        member: event.args.member,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query MemberRoleUpdated events
    const memberRoleUpdatedEvents = await this.web3Service.getEvents(
      contract,
      'MemberRoleUpdated',
      fromBlock,
      toBlock,
    );

    for (const event of memberRoleUpdatedEvents) {
      await this.handleMemberRoleUpdated({
        blockchainOrgId: event.args.orgId.toString(),
        member: event.args.member,
        newRole: event.args.newRole,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query OwnershipTransferred events
    const ownershipTransferredEvents = await this.web3Service.getEvents(
      contract,
      'OwnershipTransferred',
      fromBlock,
      toBlock,
    );

    for (const event of ownershipTransferredEvents) {
      await this.handleOwnershipTransferred({
        blockchainOrgId: event.args.orgId.toString(),
        oldOwner: event.args.oldOwner,
        newOwner: event.args.newOwner,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    return eventCount;
  }

  /**
   * Sync Timeline events for a block range
   */
  private async syncTimelineEvents(
    fromBlock: number,
    toBlock: number,
  ): Promise<number> {
    const contract = this.web3Service.getTimelineContract();
    let eventCount = 0;

    // Query TimelineCreated events
    const createdEvents = await this.web3Service.getEvents(
      contract,
      'TimelineCreated',
      fromBlock,
      toBlock,
    );

    for (const event of createdEvents) {
      await this.handleTimelineCreated({
        timelineId: event.args.timelineId.toString(),
        organizationId: event.args.organizationId.toString(),
        name: event.args.name,
        totalChapters: event.args.totalChapters.toString(),
        holderDiscount: event.args.holderDiscount.toString(),
        creator: event.args.creator,
        createdAt: event.args.createdAt.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query ChapterAdded events
    const chapterAddedEvents = await this.web3Service.getEvents(
      contract,
      'ChapterAdded',
      fromBlock,
      toBlock,
    );

    for (const event of chapterAddedEvents) {
      await this.handleChapterAdded({
        timelineId: event.args.timelineId.toString(),
        chapterNumber: event.args.chapterNumber.toString(),
        identityId: event.args.identityId.toString(),
        requiresPrevious: event.args.requiresPrevious,
        addedAt: event.args.addedAt.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query ChapterCompleted events
    const chapterCompletedEvents = await this.web3Service.getEvents(
      contract,
      'ChapterCompleted',
      fromBlock,
      toBlock,
    );

    for (const event of chapterCompletedEvents) {
      await this.handleChapterCompleted({
        timelineId: event.args.timelineId.toString(),
        chapterNumber: event.args.chapterNumber.toString(),
        user: event.args.user,
        completedAt: event.args.completedAt.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query TimelineCompleted events
    const timelineCompletedEvents = await this.web3Service.getEvents(
      contract,
      'TimelineCompleted',
      fromBlock,
      toBlock,
    );

    for (const event of timelineCompletedEvents) {
      await this.handleTimelineCompleted({
        timelineId: event.args.timelineId.toString(),
        user: event.args.user,
        completedAt: event.args.completedAt.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query TimelineUpdated events
    const timelineUpdatedEvents = await this.web3Service.getEvents(
      contract,
      'TimelineUpdated',
      fromBlock,
      toBlock,
    );

    for (const event of timelineUpdatedEvents) {
      await this.handleTimelineUpdated({
        timelineId: event.args.timelineId.toString(),
        name: event.args.name,
        description: event.args.description,
        holderDiscount: event.args.holderDiscount.toString(),
        isActive: event.args.isActive,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    return eventCount;
  }

  /**
   * Sync PaymentSplitter events for a block range
   */
  private async syncPaymentSplitterEvents(
    fromBlock: number,
    toBlock: number,
  ): Promise<number> {
    const contract = this.web3Service.getPaymentSplitterContract();
    let eventCount = 0;

    // Query RoyaltyConfigured events
    const royaltyConfiguredEvents = await this.web3Service.getEvents(
      contract,
      'RoyaltyConfigured',
      fromBlock,
      toBlock,
    );

    for (const event of royaltyConfiguredEvents) {
      await this.handleRoyaltyConfigured({
        identityId: event.args.identityId.toString(),
        royaltyPercentage: event.args.royaltyPercentage.toString(),
        splitCount: event.args.splitCount.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query PaymentReceived events
    const paymentReceivedEvents = await this.web3Service.getEvents(
      contract,
      'PaymentReceived',
      fromBlock,
      toBlock,
    );

    for (const event of paymentReceivedEvents) {
      await this.handlePaymentReceived({
        identityId: event.args.identityId.toString(),
        payer: event.args.payer,
        amount: event.args.amount.toString(),
        isPrimarySale: event.args.isPrimarySale,
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query PaymentSplit events
    const paymentSplitEvents = await this.web3Service.getEvents(
      contract,
      'PaymentSplit',
      fromBlock,
      toBlock,
    );

    for (const event of paymentSplitEvents) {
      await this.handlePaymentSplit({
        identityId: event.args.identityId.toString(),
        recipient: event.args.recipient,
        amount: event.args.amount.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query Withdrawal events
    const withdrawalEvents = await this.web3Service.getEvents(
      contract,
      'Withdrawal',
      fromBlock,
      toBlock,
    );

    for (const event of withdrawalEvents) {
      await this.handleWithdrawal({
        recipient: event.args.recipient,
        amount: event.args.amount.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    // Query RoyaltyUpdated events
    const royaltyUpdatedEvents = await this.web3Service.getEvents(
      contract,
      'RoyaltyUpdated',
      fromBlock,
      toBlock,
    );

    for (const event of royaltyUpdatedEvents) {
      await this.handleRoyaltyUpdated({
        identityId: event.args.identityId.toString(),
        newRoyaltyPercentage: event.args.newRoyaltyPercentage.toString(),
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      });
      eventCount++;
    }

    return eventCount;
  }

  /**
   * Resume sync from last processed block on startup.
   * Uses a MongoDB-backed distributed lock to prevent concurrent syncs
   * across multiple dynos. Only one dyno will hold the lock at a time.
   */
  async resumeSyncOnStartup(): Promise<void> {
    // Try to acquire a lock to prevent duplicate syncs across multiple dynos
    const lockKey = 'blockchain-sync-lock';
    const lockDuration = 20000; // 20 seconds (longer than sync cycle)

    try {
      // Distributed lock backed by MongoDB.
      // We store the lock expiry time in the `metadata.lockExpiresAt` field
      // so the query correctly compares timestamps (not block numbers).
      const now = new Date();
      const lockExpiresAt = new Date(now.getTime() + lockDuration);

      const lock = await this.blockchainSyncModel.findOneAndUpdate(
        {
          contractAddress: lockKey,
          $or: [
            { 'metadata.lockExpiresAt': { $lt: now } }, // Lock has expired
            { 'metadata.lockExpiresAt': { $exists: false } }, // No lock exists yet
          ],
        },
        {
          $set: {
            contractAddress: lockKey,
            contractType: 'AccessControl' as any, // Must satisfy schema enum – we filter it out by key below
            lastSyncedBlock: 0,
            status: 'active',
            'metadata.lockExpiresAt': lockExpiresAt,
            'metadata.isLock': true,
          },
        },
        { upsert: true, new: true },
      );

      // If we couldn't acquire the lock, another dyno is syncing
      if (!lock) {
        return;
      }

      // We have the lock, proceed with sync
      const syncStates = await this.getAllSyncStates();
      let totalEventsProcessed = 0;
      let contractsProcessed = 0;

      for (const syncState of syncStates) {
        // Skip the distributed lock sentinel record
        if (
          syncState.contractAddress === lockKey ||
          (syncState.metadata as any)?.isLock === true
        ) {
          continue;
        }

        // Auto-recovery: Retry contracts in error state after cooldown period
        if (syncState.status === 'error') {
          const shouldRetry = await this.shouldRetryErroredContract(syncState);
          if (shouldRetry) {
            this.logger.log(
              `Auto-recovering ${syncState.contractType} from error state (last error: ${syncState.lastErrorAt})`,
            );
            // Reset to active to allow retry
            await this.blockchainSyncModel.findOneAndUpdate(
              { contractAddress: syncState.contractAddress },
              {
                $set: {
                  status: 'active',
                },
              },
            );
            syncState.status = 'active'; // Update local copy
          } else {
            // Skip this contract for now
            continue;
          }
        }

        if (syncState.status === 'active') {
          try {
            const result = await this.syncHistoricalEvents(syncState.contractAddress);
            totalEventsProcessed += result.eventsSynced;
            contractsProcessed++;

            // Add 500ms delay between contracts (reduced from 2s for paid plan)
            // Paid plan has much higher rate limits
            if (contractsProcessed < syncStates.length - 1) { // -1 for lock record
              await new Promise(resolve => setTimeout(resolve, 500));
            }
          } catch (error) {
            this.logger.error(
              `Failed to resume sync for ${syncState.contractAddress}: ${error.message}`,
              error.stack,
            );
          }
        }
      }

      // Always log sync cycle completion for monitoring
      this.logger.log(
        `Sync cycle complete - ${contractsProcessed} contracts checked, ${totalEventsProcessed} events processed`,
      );
    } catch (error) {
      // Lock acquisition failed or sync error - just log and continue
      // Another dyno is likely handling the sync
    }
  }

  /**
   * Determine if an errored contract should be retried
   * Uses exponential backoff: 2min, 5min, 10min, 20min, then every 30min
   * More conservative to prevent circuit breaker from opening repeatedly
   */
  private async shouldRetryErroredContract(
    syncState: any,
  ): Promise<boolean> {
    if (!syncState.lastErrorAt) {
      // No error timestamp, safe to retry
      return true;
    }

    const now = new Date();
    const errorAge = now.getTime() - new Date(syncState.lastErrorAt).getTime();
    const minutesSinceError = errorAge / (1000 * 60);

    // More conservative exponential backoff strategy
    // Prevents hammering the RPC when rate limited or circuit breaker is open
    // 1st retry: after 2 minutes (increased from 1min)
    // 2nd retry: after 5 minutes (increased from 2min)
    // 3rd retry: after 10 minutes (increased from 5min)
    // 4th retry: after 20 minutes (new tier)
    // 5th+ retry: after 30 minutes

    if (minutesSinceError < 2) {
      return false; // Too soon, wait at least 2 minutes
    }

    if (minutesSinceError >= 30) {
      return true; // After 30 min, always retry
    }

    // For errors within last 30 minutes, use progressive backoff
    const errorCount = syncState.errorCount || 0;

    if (errorCount === 0 && minutesSinceError >= 2) return true;
    if (errorCount === 1 && minutesSinceError >= 5) return true;
    if (errorCount === 2 && minutesSinceError >= 10) return true;
    if (errorCount === 3 && minutesSinceError >= 20) return true;
    if (errorCount >= 4 && minutesSinceError >= 30) return true;

    return false;
  }

  /**
   * Reset sync position to the current block for ALL contracts.
   *
   * Use this via the admin API when the sync is stuck (e.g. after a circuit
   * breaker storm) and you want to resume from the chain tip instead of
   * replaying a potentially huge block range. After calling this, the next
   * polling cycle will pick up from the current block onward and will only
   * process new events going forward.
   *
   * This also resets error counts and forces contracts back to 'active' status
   * so the error-backoff logic doesn't delay recovery.
   */
  async resetSyncToCurrentBlock(): Promise<{
    currentBlock: number;
    contractsReset: string[];
    errors: string[];
  }> {
    const errors: string[] = [];
    const contractsReset: string[] = [];

    // Guard: don't reset if circuit breaker is open — we can't even fetch the
    // current block. Tell the caller to retry once the RPC is healthy.
    if (this.web3Service.isCircuitBreakerOpen()) {
      throw new Error(
        'Circuit breaker is open — cannot fetch current block number. ' +
        'Wait for the RPC provider to recover (up to 60 seconds) and try again.',
      );
    }

    const currentBlock = await this.web3Service.getBlockNumber();
    this.logger.log(
      `[resetSyncToCurrentBlock] Resetting all contracts to block ${currentBlock}`,
    );

    const syncStates = await this.getAllSyncStates();
    const lockKey = 'blockchain-sync-lock';

    for (const syncState of syncStates) {
      // Skip the distributed lock sentinel record
      if (
        syncState.contractAddress === lockKey ||
        (syncState.metadata as any)?.isLock === true
      ) {
        continue;
      }

      try {
        await this.blockchainSyncModel.findOneAndUpdate(
          { contractAddress: syncState.contractAddress },
          {
            $set: {
              lastSyncedBlock: currentBlock,
              lastSyncedAt: new Date(),
              status: 'active',
              lastError: null,
              lastErrorAt: null,
              errorCount: 0,
            },
          },
        );

        contractsReset.push(
          `${syncState.contractType} (${syncState.contractAddress}) → block ${currentBlock}`,
        );

        this.logger.log(
          `[resetSyncToCurrentBlock] ${syncState.contractType} reset to block ${currentBlock}`,
        );
      } catch (error) {
        const msg = `Failed to reset ${syncState.contractType}: ${error.message}`;
        this.logger.error(`[resetSyncToCurrentBlock] ${msg}`);
        errors.push(msg);
      }
    }

    this.logger.log(
      `[resetSyncToCurrentBlock] Done — ${contractsReset.length} contracts reset, ${errors.length} errors`,
    );

    return { currentBlock, contractsReset, errors };
  }

  /**
   * Detect and handle blockchain reorganizations
   * Compares block hashes to detect reorgs
   */
  async detectReorganization(
    contractAddress: string,
  ): Promise<{ hasReorg: boolean; reorgBlock?: number }> {
    const syncState = await this.getSyncState(contractAddress);
    if (!syncState || syncState.lastSyncedBlock === 0) {
      return { hasReorg: false };
    }

    try {
      // Get the last synced block hash from our database
      const lastSyncedBlock = syncState.lastSyncedBlock;

      // Get the current block hash from the blockchain
      const provider = await this.web3Service.getProvider();
      const currentBlock = await provider.getBlock(lastSyncedBlock);

      if (!currentBlock) {
        this.logger.warn(
          `Block ${lastSyncedBlock} not found on chain, possible reorg`,
        );
        return { hasReorg: true, reorgBlock: lastSyncedBlock };
      }

      // Store block hash if not already stored
      if (!syncState.lastBlockHash) {
        await this.blockchainSyncModel.findOneAndUpdate(
          { contractAddress },
          { $set: { lastBlockHash: currentBlock.hash } },
        );
        return { hasReorg: false };
      }

      // Compare block hashes
      if (syncState.lastBlockHash !== currentBlock.hash) {
        this.logger.warn(
          `Blockchain reorganization detected at block ${lastSyncedBlock}`,
        );
        this.logger.warn(
          `Expected hash: ${syncState.lastBlockHash}, Got: ${currentBlock.hash}`,
        );

        // Find the common ancestor block
        const reorgBlock = await this.findCommonAncestor(
          contractAddress,
          lastSyncedBlock,
        );

        return { hasReorg: true, reorgBlock };
      }

      return { hasReorg: false };
    } catch (error) {
      this.logger.error(
        `Error detecting reorganization: ${error.message}`,
        error.stack,
      );
      return { hasReorg: false };
    }
  }

  /**
   * Find the common ancestor block before reorganization
   */
  private async findCommonAncestor(
    contractAddress: string,
    startBlock: number,
  ): Promise<number> {
    const provider = await this.web3Service.getProvider();
    let blockNumber = startBlock;

    // Go back up to 100 blocks to find common ancestor
    const maxReorgDepth = 100;

    for (let i = 0; i < maxReorgDepth && blockNumber > 0; i++) {
      blockNumber--;

      try {
        const block = await provider.getBlock(blockNumber);
        if (block) {
          // Found a valid block, this is our common ancestor
          this.logger.log(`Found common ancestor at block ${blockNumber}`);
          return blockNumber;
        }
      } catch (error) {
        this.logger.warn(`Block ${blockNumber} not accessible: ${error.message}`);
      }
    }

    // If we couldn't find a common ancestor, go back to a safe depth
    const safeBlock = Math.max(0, startBlock - maxReorgDepth);
    this.logger.warn(
      `Could not find common ancestor, reverting to block ${safeBlock}`,
    );
    return safeBlock;
  }

  /**
   * Handle blockchain reorganization
   * Reverts affected database changes and re-processes canonical chain
   */
  async handleReorganization(
    contractAddress: string,
    reorgBlock: number,
  ): Promise<void> {
    this.logger.warn(
      `Handling reorganization for ${contractAddress} from block ${reorgBlock}`,
    );

    const syncState = await this.getSyncState(contractAddress);
    if (!syncState) {
      throw new Error(`Sync state not found for contract ${contractAddress}`);
    }

    try {
      // Step 1: Revert database changes for affected blocks
      await this.revertDatabaseChanges(
        contractAddress,
        reorgBlock,
        syncState.lastSyncedBlock,
      );

      // Step 2: Update sync state to reorg block
      await this.setLastSyncedBlock(contractAddress, reorgBlock);

      // Step 3: Clear the stored block hash
      await this.blockchainSyncModel.findOneAndUpdate(
        { contractAddress },
        { $unset: { lastBlockHash: '' } },
      );

      // Step 4: Re-sync from reorg block to current block
      await this.syncHistoricalEvents(contractAddress, reorgBlock + 1);

      // Step 5: Log reorganization event
      await this.logReorganizationEvent(
        contractAddress,
        reorgBlock,
        syncState.lastSyncedBlock,
      );

      this.logger.log(
        `Reorganization handled successfully for ${contractAddress}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to handle reorganization: ${error.message}`,
        error.stack,
      );

      // Update sync state with error
      await this.blockchainSyncModel.findOneAndUpdate(
        { contractAddress },
        {
          $set: {
            status: 'error',
            lastError: `Reorganization handling failed: ${error.message}`,
            lastErrorAt: new Date(),
          },
        },
      );

      throw error;
    }
  }

  /**
   * Revert database changes for blocks affected by reorganization
   */
  private async revertDatabaseChanges(
    contractAddress: string,
    fromBlock: number,
    toBlock: number,
  ): Promise<void> {
    this.logger.log(
      `Reverting database changes for blocks ${fromBlock} to ${toBlock}`,
    );

    // Revert activities created in affected blocks
    const activitiesDeleted = await this.activityService['activityModel']
      .deleteMany({
        'metadata.blockNumber': { $gte: fromBlock, $lte: toBlock },
      })
      .exec();

    this.logger.log(
      `Reverted ${activitiesDeleted.deletedCount} activity entries`,
    );

    // Revert transactions recorded in affected blocks
    const transactionsDeleted = await this.transactionsService['transactionModel']
      .deleteMany({
        blockNumber: { $gte: fromBlock, $lte: toBlock },
      })
      .exec();

    this.logger.log(
      `Reverted ${transactionsDeleted.deletedCount} transaction records`,
    );

    // Note: For identity ownership and credentials, we would need more sophisticated
    // logic to revert state changes. This is a simplified implementation.
    // In production, consider using a more robust event sourcing pattern.

    this.logger.log('Database changes reverted successfully');
  }

  /**
   * Log reorganization event for monitoring
   */
  private async logReorganizationEvent(
    contractAddress: string,
    reorgBlock: number,
    previousBlock: number,
  ): Promise<void> {
    await this.activityService.create({
      type: 'system',
      title: 'Blockchain Reorganization Detected',
      description: `Reorganization detected for contract ${contractAddress}. Reverted from block ${previousBlock} to ${reorgBlock}`,
      metadata: {
        contractAddress,
        reorgBlock,
        previousBlock,
        blocksAffected: previousBlock - reorgBlock,
        timestamp: new Date().toISOString(),
      },
      isPublic: false,
    });

    this.logger.warn(
      `Reorganization event logged: ${previousBlock - reorgBlock} blocks affected`,
    );
  }

  /**
   * Periodic reorganization check (should be called by a cron job)
   */
  async checkForReorganizations(): Promise<void> {
    this.logger.log('Checking for blockchain reorganizations...');

    const syncStates = await this.getAllSyncStates();

    for (const syncState of syncStates) {
      try {
        const { hasReorg, reorgBlock } = await this.detectReorganization(
          syncState.contractAddress,
        );

        if (hasReorg && reorgBlock !== undefined) {
          await this.handleReorganization(
            syncState.contractAddress,
            reorgBlock,
          );
        }
      } catch (error) {
        this.logger.error(
          `Error checking reorganization for ${syncState.contractAddress}: ${error.message}`,
          error.stack,
        );
      }
    }

    this.logger.log('Reorganization check complete');
  }

  /**
   * Verify database consistency with blockchain
   * Checks ownership records and credential attestations against on-chain data
   */
  async verifyDatabaseConsistency(): Promise<{
    isConsistent: boolean;
    discrepancies: Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
    }>;
    summary: {
      totalChecked: number;
      discrepanciesFound: number;
      ownershipChecks: number;
      credentialChecks: number;
    };
  }> {
    this.logger.log('Starting database consistency verification...');

    const discrepancies: Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
    }> = [];

    let totalChecked = 0;
    let ownershipChecks = 0;
    let credentialChecks = 0;

    try {
      // Check identity ownership records
      const ownershipDiscrepancies = await this.verifyOwnershipRecords();
      discrepancies.push(...ownershipDiscrepancies);
      ownershipChecks = ownershipDiscrepancies.length;
      totalChecked += ownershipChecks;

      // Check credential attestations
      const credentialDiscrepancies = await this.verifyCredentialAttestations();
      discrepancies.push(...credentialDiscrepancies);
      credentialChecks = credentialDiscrepancies.length;
      totalChecked += credentialChecks;

      const isConsistent = discrepancies.length === 0;

      if (!isConsistent) {
        this.logger.warn(
          `Consistency check found ${discrepancies.length} discrepancies`,
        );

        // Log high severity discrepancies
        const highSeverity = discrepancies.filter((d) => d.severity === 'high');
        if (highSeverity.length > 0) {
          this.logger.error(
            `Found ${highSeverity.length} high severity discrepancies`,
          );
        }
      } else {
        this.logger.log('Database is consistent with blockchain');
      }

      return {
        isConsistent,
        discrepancies,
        summary: {
          totalChecked,
          discrepanciesFound: discrepancies.length,
          ownershipChecks,
          credentialChecks,
        },
      };
    } catch (error) {
      this.logger.error(
        `Error during consistency verification: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Verify identity ownership records against blockchain
   */
  private async verifyOwnershipRecords(): Promise<
    Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
    }>
  > {
    const discrepancies: Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
    }> = [];

    try {
      // Get sample of ownership records to verify
      // In production, you might want to verify all records or use a more sophisticated sampling strategy
      const sampleSize = 100;
      const ownerships = await this.identitiesService['ownershipModel']
        .find()
        .limit(sampleSize)
        .exec();

      this.logger.log(`Verifying ${ownerships.length} ownership records...`);

      const contract = this.web3Service.getIdentityContract();

      for (const ownership of ownerships) {
        try {
          // Query blockchain for token owner
          const onChainOwner = await contract.ownerOf(ownership.tokenId);

          // Compare with database record
          if (
            onChainOwner.toLowerCase() !== ownership.ownerAddress.toLowerCase()
          ) {
            discrepancies.push({
              type: 'ownership_mismatch',
              description: `Token ${ownership.tokenId}: Database owner ${ownership.ownerAddress} does not match on-chain owner ${onChainOwner}`,
              severity: 'high',
            });
          }
        } catch (error) {
          // Token might not exist on-chain
          discrepancies.push({
            type: 'ownership_not_found',
            description: `Token ${ownership.tokenId}: Not found on blockchain (${error.message})`,
            severity: 'medium',
          });
        }
      }

      this.logger.log(
        `Ownership verification complete: ${discrepancies.length} discrepancies found`,
      );
    } catch (error) {
      this.logger.error(
        `Error verifying ownership records: ${error.message}`,
        error.stack,
      );
    }

    return discrepancies;
  }

  /**
   * Verify credential attestations against blockchain
   */
  private async verifyCredentialAttestations(): Promise<
    Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
    }>
  > {
    const discrepancies: Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
    }> = [];

    try {
      // Get sample of credentials to verify
      const sampleSize = 100;
      const credentials = await this.credentialsService['credentialModel']
        .find()
        .limit(sampleSize)
        .exec();

      this.logger.log(`Verifying ${credentials.length} credential attestations...`);

      const contract = this.web3Service.getCredentialContract();

      for (const credential of credentials) {
        try {
          // Query blockchain for attestation
          const attestation = await contract.verifyCredential(
            credential.attestationId,
          );

          // Check if attestation exists
          if (!attestation.isValid && credential.status === 'active') {
            discrepancies.push({
              type: 'attestation_mismatch',
              description: `Credential ${credential._id}: Database shows active but blockchain shows invalid`,
              severity: 'high',
            });
          }

          // Check revocation status
          if (attestation.isRevoked && credential.status !== 'revoked') {
            discrepancies.push({
              type: 'revocation_mismatch',
              description: `Credential ${credential._id}: Database shows ${credential.status} but blockchain shows revoked`,
              severity: 'high',
            });
          }

          // Check recipient address
          if (
            attestation.recipient.toLowerCase() !==
            credential.recipientAddress.toLowerCase()
          ) {
            discrepancies.push({
              type: 'recipient_mismatch',
              description: `Credential ${credential._id}: Database recipient ${credential.recipientAddress} does not match blockchain recipient ${attestation.recipient}`,
              severity: 'high',
            });
          }
        } catch (error) {
          // Attestation might not exist on-chain
          discrepancies.push({
            type: 'attestation_not_found',
            description: `Credential ${credential._id}: Attestation ${credential.attestationId} not found on blockchain (${error.message})`,
            severity: 'medium',
          });
        }
      }

      this.logger.log(
        `Credential verification complete: ${discrepancies.length} discrepancies found`,
      );
    } catch (error) {
      this.logger.error(
        `Error verifying credential attestations: ${error.message}`,
        error.stack,
      );
    }

    return discrepancies;
  }

  /**
   * Generate consistency report
   */
  async generateConsistencyReport(): Promise<{
    timestamp: Date;
    isConsistent: boolean;
    discrepancies: Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
    }>;
    summary: {
      totalChecked: number;
      discrepanciesFound: number;
      ownershipChecks: number;
      credentialChecks: number;
    };
    recommendations: string[];
  }> {
    const result = await this.verifyDatabaseConsistency();

    const recommendations: string[] = [];

    if (!result.isConsistent) {
      const highSeverity = result.discrepancies.filter(
        (d) => d.severity === 'high',
      );
      const mediumSeverity = result.discrepancies.filter(
        (d) => d.severity === 'medium',
      );

      if (highSeverity.length > 0) {
        recommendations.push(
          `Immediate action required: ${highSeverity.length} high severity discrepancies found`,
        );
        recommendations.push(
          'Review and manually reconcile high severity discrepancies',
        );
      }

      if (mediumSeverity.length > 0) {
        recommendations.push(
          `${mediumSeverity.length} medium severity discrepancies found`,
        );
        recommendations.push(
          'Consider re-syncing affected data from blockchain',
        );
      }

      recommendations.push('Run consistency check more frequently');
      recommendations.push('Review blockchain sync logs for errors');
    } else {
      recommendations.push('Database is consistent with blockchain');
      recommendations.push('Continue regular consistency checks');
    }

    return {
      timestamp: new Date(),
      ...result,
      recommendations,
    };
  }

  /**
   * Alert on discrepancies (can be extended to send notifications)
   */
  async alertOnDiscrepancies(
    discrepancies: Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
    }>,
  ): Promise<void> {
    const highSeverity = discrepancies.filter((d) => d.severity === 'high');

    if (highSeverity.length > 0) {
      this.logger.error(
        `ALERT: ${highSeverity.length} high severity consistency discrepancies detected`,
      );

      // Log each high severity discrepancy
      for (const discrepancy of highSeverity) {
        this.logger.error(
          `[${discrepancy.type}] ${discrepancy.description}`,
        );
      }

      // Create system activity for monitoring
      await this.activityService.create({
        type: 'system',
        title: 'Database Consistency Alert',
        description: `${highSeverity.length} high severity discrepancies detected during consistency check`,
        isPublic: false,
      });

      // TODO: Send email/Slack notification to administrators
      await this.adminAlertService.sendBlockchainSyncAlert(highSeverity);
    }
  }
}
