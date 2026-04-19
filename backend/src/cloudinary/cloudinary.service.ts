import {
  Injectable,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { v2 as cloudinary, UploadApiResponse, UploadApiErrorResponse } from 'cloudinary';
import { ConfigService } from '@nestjs/config';
import * as streamifier from 'streamifier';
import * as CircuitBreaker from 'opossum';
import { createCircuitBreaker } from '../common/utils/circuit-breaker.util';

@Injectable()
export class CloudinaryService {
  private readonly MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
  private readonly ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'gif', 'webp'];
  private readonly ALLOWED_DOCUMENT_FORMATS = ['pdf', 'jpg', 'jpeg', 'png'];
  private readonly uploadCircuitBreaker: CircuitBreaker<any, any>;

  constructor(private configService: ConfigService) {
    // Initialize Cloudinary
    cloudinary.config({
      cloud_name: this.configService.get<string>('CLOUDINARY_CLOUD_NAME'),
      api_key: this.configService.get<string>('CLOUDINARY_API_KEY'),
      api_secret: this.configService.get<string>('CLOUDINARY_API_SECRET'),
    });

    // Create circuit breaker for Cloudinary uploads
    this.uploadCircuitBreaker = createCircuitBreaker(
      this.uploadToCloudinary.bind(this),
      {
        timeout: 30000, // 30 seconds
        errorThresholdPercentage: 50,
        resetTimeout: 30000,
        name: 'cloudinary-upload',
      },
    );

    // Set fallback for upload operations
    this.uploadCircuitBreaker.fallback(() => {
      throw new InternalServerErrorException(
        'Cloudinary service is currently unavailable. Please try again later.',
      );
    });
  }

  /**
   * Upload avatar image to Cloudinary
   */
  async uploadAvatar(
    file: Express.Multer.File,
    userId: string,
  ): Promise<string> {
    // Validate file
    this.validateFile(file);

    try {
      const result = await this.uploadCircuitBreaker.fire(file.buffer, {
        folder: 'eyekon/avatars',
        public_id: `avatar_${userId}_${Date.now()}`,
        transformation: [
          { width: 400, height: 400, crop: 'fill', gravity: 'face' },
          { quality: 'auto', fetch_format: 'auto' },
        ],
      });

      return result.secure_url;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upload avatar: ${error.message}`,
      );
    }
  }

  /**
   * Upload identity image to Cloudinary
   */
  async uploadIdentityImage(
    file: Express.Multer.File,
    identityId: string,
  ): Promise<string> {
    // Validate file
    this.validateFile(file);

    try {
      const result = await this.uploadCircuitBreaker.fire(file.buffer, {
        folder: 'eyekon/identities',
        public_id: `identity_${identityId}_${Date.now()}`,
        transformation: [
          { width: 1200, height: 1200, crop: 'limit' },
          { quality: 'auto', fetch_format: 'auto' },
        ],
      });

      return result.secure_url;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upload identity image: ${error.message}`,
      );
    }
  }

  /**
   * Upload exclusive content to Cloudinary
   */
  async uploadContent(
    file: Express.Multer.File,
    contentId: string,
    type: 'image' | 'video' | 'document',
  ): Promise<string> {
    // Validate file
    this.validateFile(file);

    try {
      const resourceType = type === 'video' ? 'video' : 'auto';
      const result = await this.uploadCircuitBreaker.fire(file.buffer, {
        folder: `eyekon/content/${type}s`,
        public_id: `content_${contentId}_${Date.now()}`,
        resource_type: resourceType,
      });

      return result.secure_url;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upload content: ${error.message}`,
      );
    }
  }

  /**
   * Upload KYB document to Cloudinary (supports PDF and images)
   */
  async uploadKybDocument(
    file: Express.Multer.File,
    organizationId: string,
    documentType: 'registration' | 'tax' | 'address' | 'representative_id',
  ): Promise<string> {
    // Validate KYB document
    this.validateKybDocument(file);

    try {
      const result = await this.uploadCircuitBreaker.fire(file.buffer, {
        folder: `eyekon/kyb/${organizationId}`,
        public_id: `${documentType}_${Date.now()}`,
        resource_type: 'auto', // Supports both images and PDFs
        access_mode: 'authenticated', // Restrict access
      });

      return result.secure_url;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upload KYB document: ${error.message}`,
      );
    }
  }

  /**
   * Upload KYC document to Cloudinary (supports images only)
   */
  async uploadKycDocument(
    file: Express.Multer.File,
    userId: string,
    documentType: 'id_front' | 'id_back' | 'selfie',
  ): Promise<string> {
    // Validate file
    this.validateFile(file);

    try {
      const result = await this.uploadCircuitBreaker.fire(file.buffer, {
        folder: `eyekon/kyc/${userId}`,
        public_id: `${documentType}_${Date.now()}`,
        resource_type: 'image',
        access_mode: 'authenticated', // Restrict access
        transformation: [
          { width: 1200, height: 1200, crop: 'limit' },
          { quality: 'auto', fetch_format: 'auto' },
        ],
      });

      return result.secure_url;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upload KYC document: ${error.message}`,
      );
    }
  }

  /**
   * Upload generic file to Cloudinary
   */
  async uploadFile(file: Express.Multer.File): Promise<string> {
    // Validate file
    this.validateFile(file);

    try {
      const result = await this.uploadCircuitBreaker.fire(file.buffer, {
        folder: 'eyekon/files',
        public_id: `file_${Date.now()}`,
        resource_type: 'auto',
      });

      return result.secure_url;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upload file: ${error.message}`,
      );
    }
  }

  /**
   * Internal method to upload to Cloudinary
   */
  private uploadToCloudinary(
    buffer: Buffer,
    options: any,
  ): Promise<UploadApiResponse> {
    return this.uploadStream(buffer, options);
  }

  /**
   * Delete file from Cloudinary
   */
  async deleteFile(publicId: string): Promise<void> {
    try {
      await cloudinary.uploader.destroy(publicId);
    } catch (error) {
      console.error(`Failed to delete file from Cloudinary: ${error.message}`);
      // Don't throw error, just log it
    }
  }

  /**
   * Validate KYB document file
   */
  private validateKybDocument(file: Express.Multer.File): void {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    // Check file size (max 5MB)
    if (file.size > this.MAX_FILE_SIZE) {
      throw new BadRequestException(
        `File size exceeds maximum allowed size of ${this.MAX_FILE_SIZE / 1024 / 1024}MB`,
      );
    }

    // Check file type
    const fileExtension = file.originalname.split('.').pop()?.toLowerCase();
    if (!fileExtension || !this.ALLOWED_DOCUMENT_FORMATS.includes(fileExtension)) {
      throw new BadRequestException(
        `Invalid file type. Allowed types: ${this.ALLOWED_DOCUMENT_FORMATS.join(', ')}`,
      );
    }

    // Check mimetype
    const allowedMimeTypes = [
      'application/pdf',
      'image/jpeg',
      'image/jpg',
      'image/png',
    ];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        `Invalid file mimetype. Allowed types: ${allowedMimeTypes.join(', ')}`,
      );
    }
  }

  /**
   * Validate uploaded file
   */
  private validateFile(file: Express.Multer.File): void {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    // Check file size (max 5MB)
    if (file.size > this.MAX_FILE_SIZE) {
      throw new BadRequestException(
        `File size exceeds maximum allowed size of ${this.MAX_FILE_SIZE / 1024 / 1024}MB`,
      );
    }

    // Check file type
    const fileExtension = file.originalname.split('.').pop()?.toLowerCase();
    if (!fileExtension || !this.ALLOWED_FORMATS.includes(fileExtension)) {
      throw new BadRequestException(
        `Invalid file type. Allowed types: ${this.ALLOWED_FORMATS.join(', ')}`,
      );
    }

    // Check mimetype
    const allowedMimeTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/gif',
      'image/webp',
    ];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        `Invalid file mimetype. Allowed types: ${allowedMimeTypes.join(', ')}`,
      );
    }
  }

  /**
   * Upload file from buffer using stream
   */
  private uploadStream(
    buffer: Buffer,
    options: any,
  ): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        options,
        (error: UploadApiErrorResponse | undefined, result: UploadApiResponse | undefined) => {
          if (error) {
            reject(error);
          } else if (result) {
            resolve(result);
          } else {
            reject(new Error('Upload failed with no result'));
          }
        },
      );

      streamifier.createReadStream(buffer).pipe(uploadStream);
    });
  }

  /**
   * Check if Cloudinary is configured
   */
  isConfigured(): boolean {
    const cloudName = this.configService.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = this.configService.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = this.configService.get<string>('CLOUDINARY_API_SECRET');

    return !!(cloudName && apiKey && apiSecret);
  }
}
