import { Prop, Schema } from '@nestjs/mongoose';
import { Document } from 'mongoose';

/**
 * Base schema with common fields for all documents
 * Includes timestamps and soft delete functionality
 */
@Schema({ timestamps: true })
export class BaseSchema extends Document {
  @Prop({ type: Date, default: Date.now })
  createdAt: Date;

  @Prop({ type: Date, default: Date.now })
  updatedAt: Date;

  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;
}

/**
 * Decorator to add soft delete functionality to a schema
 */
export function SoftDelete() {
  return function (target: any) {
    // Add soft delete methods to the schema
    target.prototype.softDelete = function () {
      this.isDeleted = true;
      this.deletedAt = new Date();
      return this.save();
    };

    target.prototype.restore = function () {
      this.isDeleted = false;
      this.deletedAt = null;
      return this.save();
    };
  };
}

/**
 * Query helper to exclude soft-deleted documents
 */
export const excludeDeleted = () => {
  return { isDeleted: { $ne: true } };
};
