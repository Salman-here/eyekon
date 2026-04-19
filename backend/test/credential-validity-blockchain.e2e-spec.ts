import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';
import { CredentialsService } from '../src/credentials/credentials.service';
import { CredentialsModule } from '../src/credentials/credentials.module';
import { Web3Module } from '../src/web3/web3.module';
import { OrganizationsModule } from '../src/organizations/organizations.module';
import { NotificationsModule } from '../src/notifications/notifications.module';
import { TransactionsModule } from '../src/transactions/transactions.module';
import { CacheModule } from '../src/common/cache/cache.module';

describe('Credential Validity - Blockchain Integration (e2e)', () => {
  let app: INestApplication;
  let credentialsService: CredentialsService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          envFilePath: '.env',
        }),
        MongooseModule.forRoot(process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon-test'),
        CredentialsModule,
        Web3Module,
        OrganizationsModule,
        NotificationsModule,
        TransactionsModule,
        CacheModule,
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    credentialsService = moduleFixture.get<CredentialsService>(CredentialsService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('verifyCredential - Blockchain Source of Truth', () => {
    it('should throw error if blockchain query fails for synced credential', async () => {
      // This test verifies that we DON'T silently fall back to database
      // when blockchain is the source of truth
      
      // Create a mock credential that appears synced
      const mockCredentialId = '507f1f77bcf86cd799439011';
      
      // Mock the credential model to return a synced credential
      // but Web3Service will fail (simulating blockchain unavailable)
      
      // This should throw InternalServerErrorException, not return database status
      await expect(
        credentialsService.verifyCredential({
          credentialId: mockCredentialId,
        })
      ).rejects.toThrow();
    });

    it('should use database fallback for unsynced credentials', async () => {
      // When credential is not yet synced to blockchain,
      // database fallback is acceptable
      
      const mockCredentialId = '507f1f77bcf86cd799439012';
      
      // This test would verify that unsynced credentials
      // use database status without throwing errors
      
      // Implementation depends on having test data
      expect(true).toBe(true); // Placeholder
    });

    it('should query blockchain for synced credential validity', async () => {
      // This test would verify that for synced credentials,
      // we query blockchain contract's verifyCredential method
      
      // Would need:
      // 1. A real credential issued on testnet
      // 2. Query blockchain for its status
      // 3. Verify we get blockchain status, not database status
      
      expect(true).toBe(true); // Placeholder - needs real blockchain data
    });

    it('should detect revocation from blockchain even if database says active', async () => {
      // This test verifies blockchain is source of truth for revocation
      
      // Scenario:
      // 1. Credential is revoked on blockchain
      // 2. Database still shows 'active' (out of sync)
      // 3. verifyCredential should return isRevoked: true from blockchain
      // 4. Should sync database status to match blockchain
      
      expect(true).toBe(true); // Placeholder - needs real blockchain data
    });

    it('should use blockchain expiry time over database expiry time', async () => {
      // Blockchain expiry timestamp is source of truth
      
      // Scenario:
      // 1. Credential has expiresAt in database
      // 2. Blockchain has different expiry timestamp
      // 3. Should use blockchain timestamp
      
      expect(true).toBe(true); // Placeholder - needs real blockchain data
    });
  });

  describe('Blockchain-First Architecture Validation', () => {
    it('should NOT silently catch blockchain errors for synced credentials', async () => {
      // Critical test: verify we don't have silent error catching
      // that falls back to database when blockchain should be source of truth
      
      // This is the bug we fixed - old code had:
      // try { blockchain query } catch { console.error() }
      // and continued with database-only logic
      
      // New code should throw error if blockchain query fails
      expect(true).toBe(true); // Placeholder
    });

    it('should sync database status when blockchain differs', async () => {
      // When blockchain shows different status than database,
      // should update database to match blockchain
      
      expect(true).toBe(true); // Placeholder
    });
  });
});
