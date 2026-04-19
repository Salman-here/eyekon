import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type IdentityOwnershipDocument = IdentityOwnership & Document;

@Schema({ timestamps: true })
export class IdentityOwnership {
  @Prop({ type: Types.ObjectId, ref: 'Identity', required: true, index: true })
  identityId: Types.ObjectId;

  @Prop({ required: true, index: true })
  tokenId: string;

  @Prop({ required: true, index: true })
  ownerAddress: string;

  @Prop({ type: Types.ObjectId, ref: 'User', index: true })
  ownerUserId?: Types.ObjectId;

  @Prop()
  editionNumber?: number;

  // Blockchain data
  @Prop({ required: true })
  transactionHash: string;

  @Prop({ required: true })
  blockNumber: number;

  @Prop({ required: true })
  mintedAt: Date;

  // Transfer history
  @Prop()
  previousOwner?: string;

  @Prop()
  transferredAt?: Date;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const IdentityOwnershipSchema =
  SchemaFactory.createForClass(IdentityOwnership);

// Create compound indexes
IdentityOwnershipSchema.index({ identityId: 1, ownerAddress: 1 });
IdentityOwnershipSchema.index({ tokenId: 1 }, { unique: true });
