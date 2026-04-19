import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { UsersService } from './users.service';
import { User } from '../auth/schemas/user.schema';
import { Web3Service } from '../web3/web3.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';

describe('UsersService - Unit Tests', () => {
  let service: UsersService;
  let mockUserModel: any;

  let mockWeb3Service: any;
  let mockCloudinaryService: any;

  beforeEach(async () => {
    mockUserModel = {
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
    };

    mockWeb3Service = {
      verifySignature: jest.fn().mockResolvedValue(true),
    };

    mockCloudinaryService = {
      uploadImage: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getModelToken(User.name),
          useValue: mockUserModel,
        },
        {
          provide: Web3Service,
          useValue: mockWeb3Service,
        },
        {
          provide: CloudinaryService,
          useValue: mockCloudinaryService,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('User creation and retrieval', () => {
    it('should retrieve a user by ID', async () => {
      const mockUser = {
        _id: '507f1f77bcf86cd799439011', // Valid MongoDB ObjectId
        email: 'test@example.com',
        name: 'Test User',
        walletAddresses: [],
      };

      mockUserModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockUser),
      });

      const result = await service.findOne('507f1f77bcf86cd799439011');
      expect(result).toEqual(mockUser);
    });

    it('should throw error for invalid user ID', async () => {
      mockUserModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(service.findOne('507f1f77bcf86cd799439011')).rejects.toThrow();
    });
  });

  describe('Wallet address management', () => {
    it('should add wallet address to user', async () => {
      const mockUser = {
        _id: '507f1f77bcf86cd799439011',
        email: 'test@example.com',
        name: 'Test User',
        walletAddresses: [],
        save: jest.fn().mockResolvedValue(true),
      };

      mockUserModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockUser),
      });

      mockUserModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      mockWeb3Service.verifySignature.mockResolvedValue(true);

      const walletAddress = '0x1234567890123456789012345678901234567890';
      await service.addWallet('507f1f77bcf86cd799439011', { 
        walletAddress,
        signature: '0xsignature',
        message: 'test message'
      });

      expect(mockUser.walletAddresses).toHaveLength(1);
      expect(mockUser.walletAddresses[0].address).toBe(walletAddress.toLowerCase());
    });

    it('should set primary wallet address', async () => {
      const mockUser = {
        _id: '507f1f77bcf86cd799439011',
        email: 'test@example.com',
        name: 'Test User',
        walletAddresses: [
          { address: '0xabc', isPrimary: true },
          { address: '0xdef', isPrimary: false },
        ],
        save: jest.fn().mockResolvedValue(true),
      };

      mockUserModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockUser),
      });

      await service.setPrimaryWallet('507f1f77bcf86cd799439011', '0xdef');

      expect(mockUser.walletAddresses[0].isPrimary).toBe(false);
      expect(mockUser.walletAddresses[1].isPrimary).toBe(true);
    });

    it('should remove wallet address from user', async () => {
      const mockUser = {
        _id: '507f1f77bcf86cd799439011',
        email: 'test@example.com',
        name: 'Test User',
        walletAddresses: [
          { address: '0xabc', isPrimary: false },
          { address: '0xdef', isPrimary: false },
        ],
        save: jest.fn().mockResolvedValue(true),
      };

      mockUserModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockUser),
      });

      await service.removeWallet('507f1f77bcf86cd799439011', '0xabc');

      expect(mockUser.walletAddresses).toHaveLength(1);
      expect(mockUser.walletAddresses[0].address).toBe('0xdef');
    });
  });

  describe('Avatar upload and storage', () => {
    it('should update user avatar URL', async () => {
      const mockUser = {
        _id: '507f1f77bcf86cd799439011',
        email: 'test@example.com',
        name: 'Test User',
        avatarUrl: null,
      };

      const updatedUser = {
        ...mockUser,
        avatarUrl: 'https://example.com/avatar.jpg',
      };

      mockUserModel.findByIdAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(updatedUser),
      });

      const result = await service.update('507f1f77bcf86cd799439011', {
        avatarUrl: 'https://example.com/avatar.jpg',
      });

      expect(result.avatarUrl).toBe('https://example.com/avatar.jpg');
    });
  });

  describe('Validation and error handling', () => {
    it('should validate email format', () => {
      const validEmails = [
        'test@example.com',
        'user.name@example.co.uk',
        'user+tag@example.com',
      ];

      validEmails.forEach((email) => {
        expect(email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
      });
    });

    it('should handle duplicate wallet addresses', async () => {
      const mockUser = {
        _id: '507f1f77bcf86cd799439011',
        email: 'test@example.com',
        name: 'Test User',
        walletAddresses: [{ address: '0xabc', isPrimary: true }],
        save: jest.fn().mockResolvedValue(true),
      };

      mockUserModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockUser),
      });

      mockUserModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      mockWeb3Service.verifySignature.mockResolvedValue(true);

      await expect(
        service.addWallet('507f1f77bcf86cd799439011', { 
          walletAddress: '0xabc',
          signature: '0xsignature',
          message: 'test message'
        }),
      ).rejects.toThrow();
    });
  });
});
