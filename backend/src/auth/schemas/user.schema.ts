import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { BaseSchema } from '../../common/schemas/base.schema';

export type UserDocument = User & Document;

@Schema({ timestamps: true })
export class User extends BaseSchema {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true })
  passwordHash?: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ default: '' })
  bio: string;

  @Prop({ type: String, default: null })
  avatarUrl: string | null;

  @Prop({
    type: [
      {
        address: { type: String, required: true, lowercase: true },
        isPrimary: { type: Boolean, default: false },
        addedAt: { type: Date, default: Date.now },
      },
    ],
    default: [],
  })
  walletAddresses: Array<{
    address: string;
    isPrimary: boolean;
    addedAt: Date;
  }>;

  @Prop({ type: Types.ObjectId, ref: 'Identity', default: null })
  primaryIdentityId: Types.ObjectId | null;

  @Prop({
    type: String,
    enum: ['none', 'not_started', 'in_progress', 'pending', 'pending_review', 'approved', 'verified', 'rejected'],
    default: 'none',
  })
  kycStatus: string;

  @Prop({ type: Date, default: null })
  kycSubmittedAt: Date | null;

  @Prop({ type: Date, default: null })
  kycReviewedAt: Date | null;

  @Prop({
    type: {
      fullName: String,
      dateOfBirth: String,
      country: String,
      address: String,
      idType: String,
      idFrontImage: String,
      idBackImage: String,
      selfieImage: String,
    },
    default: null,
  })
  kycData: {
    fullName: string;
    dateOfBirth: string;
    country: string;
    address: string;
    idType: string;
    idFrontImage?: string;
    idBackImage?: string;
    selfieImage?: string;
  } | null;

  @Prop({
    type: String,
    enum: ['user', 'admin', 'superadmin'],
    default: 'user',
  })
  role: string;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;
}

export const UserSchema = SchemaFactory.createForClass(User);

// Create indexes
UserSchema.index({ email: 1 }, { unique: true });
UserSchema.index({ 'walletAddresses.address': 1 });
UserSchema.index({ kycStatus: 1 });
UserSchema.index({ role: 1 });

// Remove password from JSON responses
UserSchema.set('toJSON', {
  transform: function (doc, ret) {
    delete ret.passwordHash;
    return ret;
  },
  virtuals: true,
});

// Make passwordHash optional in the type
UserSchema.set('toObject', {
  transform: function (doc, ret) {
    delete ret.passwordHash;
    return ret;
  },
  virtuals: true,
});
