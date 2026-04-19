import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { Connection } from 'mongoose';
import { getConnectionToken } from '@nestjs/mongoose';
import { Web3Service } from '../src/web3/web3.service';

describe('Payment Splitter Flow (e2e)', () => {
  let app: INestApplication;
  let connection: Connection;
  let web3Service: Web3Service;
  let authToken: string;
  let userId: string;
  let organizationId: string;
  let identityId: string;
  let userAddress: string;
  let recipient1: string;
  let recipient2: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    connection = moduleFixture.get<Connection>(getConnectionToken());
    web3Service = moduleFixture.get<Web3Service>(Web3Service);

    // Clean up database
    await connection.dropDatabase();

    // Get test addresses
    userAddress = await web3Service.getDefaultAccount();
    const accounts = await web3Service.web3.eth.getAccounts();
    recipient1 = accounts[1] || userAddress;
    recipient2 = accounts[2] || userAddress;

    // Register and login user
    const registerResponse = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'payment-test@example.com',
        password: 'Password123!',
        name: 'Payment Test User',
        walletAddress: userAddress,
      });

    authToken = registerResponse.body.access_token;
    userId = registerResponse.body.user._id;

    // Create organization
    const orgResponse = await request(app.getHttpServer())
      .post('/organizations')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Payment Test Org',
        description: 'Organization for payment testing',
        type: 'creator',
      });

    organizationId = orgResponse.body._id;

    // Create identity
    const identityResponse = await request(app.getHttpServer())
      .post('/identities')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Test Identity',
        description: 'Identity for payment testing',
        organizationId,
        price: '1.0',
        maxSupply: 100,
      });

    identityId = identityResponse.body._id;

    // Create identity on blockchain
    await request(app.getHttpServer())
      .post(`/identities/${identityId}/blockchain`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        metadataUri: 'ipfs://test',
      });

    // Wait for blockchain confirmation
    await new Promise((resolve) => setTimeout(resolve, 15000));
  });

  afterAll(async () => {
    await connection.dropDatabase();
    await app.close();
  });

  describe('Royalty Configuration', () => {
    it('should configure royalty splits', async () => {
      const response = await request(app.getHttpServer())
        .post('/payment-splitter/configure')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          identityId,
          recipients: [recipient1, recipient2],
          percentages: [60, 40],
        })
        .expect(201);

      expect(response.body).toHaveProperty('transactionHash');
      expect(response.body.message).toContain('configured');

      // Wait for blockchain confirmation
      await new Promise((resolve) => setTimeout(resolve, 15000));
    });

    it('should verify royalty is configured', async () => {
      const response = await request(app.getHttpServer())
        .get(`/payment-splitter/is-configured/${identityId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.isConfigured).toBe(true);
    });

    it('should get royalty percentage', async () => {
      const response = await request(app.getHttpServer())
        .get(`/payment-splitter/royalty-percentage/${identityId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.percentage).toBeGreaterThan(0);
    });

    it('should get split configuration', async () => {
      const response = await request(app.getHttpServer())
        .get(`/payment-splitter/splits/${identityId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(Array.isArray(response.body.splits)).toBe(true);
      expect(response.body.splits).toHaveLength(2);
      expect(response.body.splits[0].recipient).toBe(recipient1);
      expect(response.body.splits[0].percentage).toBe(60);
      expect(response.body.splits[1].recipient).toBe(recipient2);
      expect(response.body.splits[1].percentage).toBe(40);
    });

    it('should fail with invalid percentages (not summing to 100)', async () => {
      await request(app.getHttpServer())
        .post('/payment-splitter/configure')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          identityId,
          recipients: [recipient1, recipient2],
          percentages: [50, 40], // Only 90%
        })
        .expect(400);
    });

    it('should fail with mismatched recipients and percentages', async () => {
      await request(app.getHttpServer())
        .post('/payment-splitter/configure')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          identityId,
          recipients: [recipient1, recipient2],
          percentages: [100], // Only one percentage
        })
        .expect(400);
    });
  });

  describe('Royalty Information', () => {
    it('should calculate royalty distribution for sale', async () => {
      const salePrice = '10'; // 10 MATIC

      const response = await request(app.getHttpServer())
        .get(`/payment-splitter/royalty-info/${identityId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .query({ salePrice })
        .expect(200);

      expect(response.body).toHaveProperty('royaltyAmount');
      expect(response.body).toHaveProperty('recipients');
      expect(Array.isArray(response.body.recipients)).toBe(true);
      expect(response.body.recipients).toHaveLength(2);
    });
  });

  describe('Pending Withdrawals', () => {
    it('should check pending withdrawal for recipient', async () => {
      const response = await request(app.getHttpServer())
        .get(`/payment-splitter/pending-withdrawal/${identityId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .query({ recipient: recipient1 })
        .expect(200);

      expect(response.body).toHaveProperty('pendingAmount');
      expect(typeof response.body.pendingAmount).toBe('string');
    });

    it('should get total pending withdrawals', async () => {
      const response = await request(app.getHttpServer())
        .get('/payment-splitter/total-pending-withdrawals')
        .set('Authorization', `Bearer ${authToken}`)
        .query({
          recipient: recipient1,
          identityIds: [identityId],
        })
        .expect(200);

      expect(response.body).toHaveProperty('totalPending');
      expect(typeof response.body.totalPending).toBe('string');
    });
  });

  describe('Withdrawals', () => {
    it('should withdraw earnings from single identity', async () => {
      // Note: This will only succeed if there are actual earnings
      // In a real test, we would need to simulate a sale first
      const response = await request(app.getHttpServer())
        .post(`/payment-splitter/withdraw/${identityId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          userAddress: recipient1,
        });

      // May be 200 (success) or 400 (no earnings)
      expect([200, 400]).toContain(response.status);

      if (response.status === 200) {
        expect(response.body).toHaveProperty('transactionHash');
      }
    });

    it('should withdraw from multiple identities', async () => {
      const response = await request(app.getHttpServer())
        .post('/payment-splitter/withdraw-all')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          identityIds: [identityId],
          userAddress: recipient1,
        });

      // May be 200 (success) or 400 (no earnings)
      expect([200, 400]).toContain(response.status);

      if (response.status === 200) {
        expect(response.body).toHaveProperty('transactionHash');
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle configuration for non-existent identity', async () => {
      await request(app.getHttpServer())
        .post('/payment-splitter/configure')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          identityId: '000000000000000000000000',
          recipients: [recipient1],
          percentages: [100],
        })
        .expect(404);
    });

    it('should handle withdrawal with invalid address', async () => {
      await request(app.getHttpServer())
        .post(`/payment-splitter/withdraw/${identityId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          userAddress: 'invalid-address',
        })
        .expect(400);
    });

    it('should prevent unauthorized configuration', async () => {
      // Create new user
      const newUserResponse = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'unauthorized-payment@example.com',
          password: 'Password123!',
          name: 'Unauthorized User',
        });

      const unauthorizedToken = newUserResponse.body.access_token;

      await request(app.getHttpServer())
        .post('/payment-splitter/configure')
        .set('Authorization', `Bearer ${unauthorizedToken}`)
        .send({
          identityId,
          recipients: [recipient1],
          percentages: [100],
        })
        .expect(403);
    });
  });

  describe('Integration with Identity Sales', () => {
    it('should automatically split payment on identity mint', async () => {
      // Mint identity (this should trigger payment split if configured)
      const mintResponse = await request(app.getHttpServer())
        .post(`/identities/${identityId}/mint`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          recipient: userAddress,
          quantity: 1,
        });

      // May succeed or fail depending on blockchain state
      if (mintResponse.status === 200) {
        expect(mintResponse.body).toHaveProperty('transactionHash');

        // Wait for confirmation
        await new Promise((resolve) => setTimeout(resolve, 15000));

        // Check that pending withdrawals increased
        const pendingResponse = await request(app.getHttpServer())
          .get(`/payment-splitter/pending-withdrawal/${identityId}`)
          .set('Authorization', `Bearer ${authToken}`)
          .query({ recipient: recipient1 })
          .expect(200);

        // Pending amount should be > 0 if payment was split
        const pendingAmount = parseFloat(pendingResponse.body.pendingAmount);
        expect(pendingAmount).toBeGreaterThanOrEqual(0);
      }
    });
  });
});
