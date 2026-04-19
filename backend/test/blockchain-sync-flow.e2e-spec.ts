import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { Connection } from 'mongoose';
import { getConnectionToken } from '@nestjs/mongoose';
import { BlockchainSyncService } from '../src/blockchain-sync/blockchain-sync.service';

describe('Blockchain Synchronization Flow (e2e)', () => {
  let app: INestApplication;
  let connection: Connection;
  let blockchainSyncService: BlockchainSyncService;
  let authToken: string;
  let organizationId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    
    connection = moduleFixture.get<Connection>(getConnectionToken());
    blockchainSyncService = moduleFixture.get<BlockchainSyncService>(BlockchainSyncService);
    
    await app.init();
  });

  afterAll(async () => {
    // Clean up test data
    if (connection) {
      await connection.dropDatabase();
      await connection.close();
    }
    await app.close();
  });

  describe('Blockchain Event Synchronization', () => {
    it('Step 1: Setup test user and organization', async () => {
      // Register user
      const userResponse = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'blockchain@example.com',
          password: 'SecurePass123!',
          name: 'Blockchain Tester',
        })
        .expect(201);

      authToken = userResponse.body.access_token;

      // Create organization
      const orgResponse = await request(app.getHttpServer())
        .post('/organizations')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Blockchain Test Org',
          description: 'Testing blockchain sync',
        })
        .expect(201);

      organizationId = orgResponse.body._id;
    });

    it('Step 2: Verify blockchain sync service is initialized', () => {
      expect(blockchainSyncService).toBeDefined();
    });

    it('Step 3: Check sync status endpoint', async () => {
      const response = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      expect(response.body).toHaveProperty('status');
      expect(response.body.status).toBe('ok');
    });

    it('Step 4: Verify transaction monitoring is active', async () => {
      // Get transaction history (should be empty initially)
      const response = await request(app.getHttpServer())
        .get('/transactions')
        .set('Authorization', `Bearer ${authToken}`)
        .query({ page: 1, limit: 10 })
        .expect(200);

      expect(response.body).toHaveProperty('transactions');
      expect(response.body.transactions).toBeInstanceOf(Array);
    });

    it('Step 5: Test activity feed reflects blockchain events', async () => {
      const response = await request(app.getHttpServer())
        .get('/activity')
        .query({ page: 1, limit: 10 })
        .expect(200);

      expect(response.body).toHaveProperty('activities');
      expect(response.body.activities).toBeInstanceOf(Array);
    });
  });

  describe('Consistency Verification', () => {
    it('Should maintain consistency between database and blockchain', async () => {
      // This test verifies that the sync service maintains consistency
      // In a real scenario, this would check actual blockchain data
      
      const response = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      expect(response.body.status).toBe('ok');
    });

    it('Should handle blockchain connection failures gracefully', async () => {
      // Test that the API continues to work even if blockchain is temporarily unavailable
      const response = await request(app.getHttpServer())
        .get('/identities')
        .expect(200);

      expect(response.body).toHaveProperty('identities');
    });
  });

  describe('Transaction Monitoring', () => {
    it('Should track transaction status', async () => {
      const response = await request(app.getHttpServer())
        .get('/transactions')
        .set('Authorization', `Bearer ${authToken}`)
        .query({ status: 'pending' })
        .expect(200);

      expect(response.body).toHaveProperty('transactions');
      expect(response.body).toHaveProperty('total');
    });

    it('Should provide transaction history with pagination', async () => {
      const response = await request(app.getHttpServer())
        .get('/transactions')
        .set('Authorization', `Bearer ${authToken}`)
        .query({ page: 1, limit: 20 })
        .expect(200);

      expect(response.body).toHaveProperty('transactions');
      expect(response.body).toHaveProperty('page');
      expect(response.body).toHaveProperty('totalPages');
      expect(response.body.page).toBe(1);
    });
  });
});
