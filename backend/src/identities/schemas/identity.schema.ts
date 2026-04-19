import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types, Schema as MongooseSchema } from 'mongoose';

export type IdentityDocument = Identity & Document;

@Schema({ timestamps: true })
export class Identity {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true })
  name: string;

  @Prop({ required: true })
  description: string;

  @Prop({ required: true })
  imageUrl: string;

  @Prop({ type: Types.ObjectId, ref: 'Organization', required: false, index: true })
  organizationId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  creatorId: Types.ObjectId;

  @Prop({ required: true, enum: ['standard', 'evolution'], index: true })
  type: 'standard' | 'evolution';

  @Prop({ type: Types.ObjectId, ref: 'Timeline', index: true })
  timelineId?: Types.ObjectId;

  @Prop()
  chapterNumber?: number;

  // Supply and pricing
  @Prop({ required: true, default: 0 })
  supply: number;

  @Prop()
  maxSupply?: number;

  @Prop({ required: true, default: '0' })
  price: string; // Wei amount as string

  @Prop({ required: true, default: true })
  isFree: boolean;

  // Access control
  @Prop({ required: true, enum: ['public', 'private', 'invite-only'], index: true, default: 'public' })
  visibility: 'public' | 'private' | 'invite-only';

  @Prop({ default: false })
  requiresPreviousChapter: boolean;

  @Prop({ type: Types.ObjectId, ref: 'Identity' })
  requiredPreviousIdentityId?: Types.ObjectId;

  @Prop()
  holderDiscount?: number; // Percentage

  // Blockchain data
  @Prop({ index: true })
  blockchainIdentityId?: string; // Identity ID from smart contract

  @Prop()
  blockchainCreatedAt?: Date;

  @Prop({
    type: String,
    enum: ['not_created', 'pending', 'synced', 'failed'],
    default: 'not_created',
  })
  blockchainSyncStatus: string;

  @Prop()
  blockchainSyncError?: string;

  @Prop()
  contractAddress?: string;

  @Prop({ enum: ['ERC721', 'ERC1155'] })
  tokenStandard?: 'ERC721' | 'ERC1155';

  @Prop({ index: true })
  ipfsHash?: string;

  @Prop()
  ipfsUrl?: string;

  // Metadata
  @Prop({
    type: [
      {
        trait_type: String,
        value: MongooseSchema.Types.Mixed,
      },
    ],
    default: [],
  })
  attributes: Array<{ trait_type: string; value: string | number }>;

  // Stats
  @Prop({ default: 0 })
  totalClaims: number;

  @Prop({ default: 0 })
  uniqueHolders: number;

  @Prop({ default: true })
  isActive: boolean;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const IdentitySchema = SchemaFactory.createForClass(Identity);

// Create compound indexes
IdentitySchema.index({ timelineId: 1, chapterNumber: 1 });
IdentitySchema.index({ organizationId: 1, type: 1 });
