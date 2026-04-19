import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type BlockchainSyncDocument = BlockchainSync & Document;

@Schema({ 
  timestamps: true,
  collection: 'blockchainsyncs' // Explicitly set collection name to prevent duplicates
})
export class BlockchainSync {
  @Prop({ required: true, unique: true, index: true })
  contractAddress: string;

  @Prop({
    required: true,
    enum: ['IdentityNFT', 'CredentialRegistry', 'AccessControl', 'Timeline', 'PaymentSplitter'],
  })
  contractType: 'IdentityNFT' | 'CredentialRegistry' | 'AccessControl' | 'Timeline' | 'PaymentSplitter';

  @Prop({ required: true, default: 0 })
  lastSyncedBlock: number;

  @Prop({ type: String })
  lastBlockHash?: string;

  @Prop({ required: true, default: 'active', enum: ['active', 'paused', 'error'] })
  status: 'active' | 'paused' | 'error';

  @Prop({ type: Date })
  lastSyncedAt?: Date;

  @Prop({ type: String })
  lastError?: string;

  @Prop({ type: Date })
  lastErrorAt?: Date;

  @Prop({ required: true, default: 0 })
  errorCount: number;

  @Prop({ required: true, default: 0 })
  totalEventsSynced: number;

  @Prop({ type: Object })
  metadata?: Record<string, any>;

  createdAt: Date;
  updatedAt: Date;
}

export const BlockchainSyncSchema =
  SchemaFactory.createForClass(BlockchainSync);

// Indexes
BlockchainSyncSchema.index({ contractAddress: 1 }, { unique: true });
BlockchainSyncSchema.index({ contractType: 1 });
BlockchainSyncSchema.index({ status: 1 });
