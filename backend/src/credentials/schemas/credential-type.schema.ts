import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type CredentialTypeDocument = CredentialType & Document;

@Schema({ timestamps: true })
export class CredentialType {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true })
  name: string;

  @Prop({ required: true })
  description: string;

  @Prop({ type: Types.ObjectId, ref: 'Organization', required: true, index: true })
  organizationId: Types.ObjectId;

  // Schema definition
  @Prop({
    type: [
      {
        name: String,
        type: { type: String, enum: ['string', 'number', 'boolean', 'date'] },
        required: Boolean,
        description: String,
      },
    ],
    required: true,
  })
  attributes: Array<{
    name: string;
    type: 'string' | 'number' | 'boolean' | 'date';
    required: boolean;
    description?: string;
  }>;

  // Configuration
  @Prop({ required: true, default: false })
  transferable: boolean;

  @Prop({
    required: true,
    enum: ['never', 'date', 'duration'],
    default: 'never',
  })
  expiryType: 'never' | 'date' | 'duration';

  @Prop()
  expiryDuration?: number; // In seconds

  // Stats
  @Prop({ default: 0 })
  totalIssued: number;

  @Prop({ default: 0 })
  activeCount: number;

  @Prop({ default: 0 })
  revokedCount: number;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const CredentialTypeSchema =
  SchemaFactory.createForClass(CredentialType);

// Create indexes
CredentialTypeSchema.index({ name: 1 });
