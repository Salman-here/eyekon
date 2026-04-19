import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { BaseSchema } from '../../common/schemas/base.schema';

export type OrganizationMemberDocument = OrganizationMember & Document;

@Schema({ timestamps: true })
export class OrganizationMember extends BaseSchema {
  @Prop({ type: Types.ObjectId, ref: 'Organization', required: true })
  organizationId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({
    type: String,
    enum: ['owner', 'admin', 'member'],
    required: true,
  })
  role: string;

  @Prop({ type: Date, default: Date.now })
  addedAt: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  addedBy: Types.ObjectId;
}

export const OrganizationMemberSchema = SchemaFactory.createForClass(
  OrganizationMember,
);

// Create indexes
OrganizationMemberSchema.index(
  { organizationId: 1, userId: 1 },
  { unique: true },
);
OrganizationMemberSchema.index({ userId: 1 });
OrganizationMemberSchema.index({ role: 1 });
