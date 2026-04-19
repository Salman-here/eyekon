import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { Connection } from 'mongoose';
import { getConnectionToken } from '@nestjs/mongoose';

describe('Identity Minting Flow (e2e)', () => {
  let app: INestApplication;
  let connection: Connection;
  let authToken: string;
  let userId: string;
  let organizationId: string;
  let identityId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    
    connection = moduleFixture.get<Connection>(getConnectionToken());
    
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

  describe('Complete Identity Minting Flow', () => {
    it('Step 1: Register a new user', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'creator@example.com',
          password: 'SecurePass123!',
          name: 'Test Creator',
        })
        .expect(201);

      expect(response.body).toHaveProperty('access_token');
      expect(response.body).toHaveProperty('user');
      
      authToken = response.body.access_token;
      userId = response.body.user._id;
    });

    it('Step 2: Create an organization', async () => {
      const response = await request(app.getHttpServer())
        .post('/organizations')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Test Organization',
          description: 'Organization for testing identity minting',
          website: 'https://test.org',
        })
        .expect(201);

      expect(response.body).toHaveProperty('_id');
      expect(response.body.name).toBe('Test Organization');
      expect(response.body.ownerUserId).toBe(userId);
      
      organizationId = response.body._id;
    });

    it('Step 3: Create an identity', async () => {
      const response = await request(app.getHttpServer())
        .post('/identities')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          organizationId,
          name: 'Test Identity NFT',
          description: 'A test identity for minting',
          imageUrl: 'https://example.com/image.png',
          type: 'standard',
          visibility: 'public',
          tokenStandard: 'ERC721',
          maxSupply: 100,
          price: '0',
          isFree: true,
          attributes: [
            { trait_type: 'Category', value: 'Test' },
            { trait_type: 'Rarity', value: 'Common' },
          ],
        })
        .expect(201);

      expect(response.body).toHaveProperty('_id');
      expect(response.body.name).toBe('Test Identity NFT');
      expect(response.body).toHaveProperty('ipfsHash');
      expect(response.body).toHaveProperty('ipfsUrl');
      expect(response.body.supply).toBe(0);
      
      identityId = response.body._id;
    });

    it('Step 4: Verify identity is publicly accessible', async () => {
      const response = await request(app.getHttpServer())
        .get(`/identities/${identityId}`)
        .expect(200);

      expect(response.body._id).toBe(identityId);
      expect(response.body.name).toBe('Test Identity NFT');
      expect(response.body.visibility).toBe('public');
    });

    it('Step 5: List all identities and verify new identity appears', async () => {
      const response = await request(app.getHttpServer())
        .get('/identities')
        .query({ organizationId })
        .expect(200);

      expect(response.body).toHaveProperty('identities');
      expect(response.body.identities).toBeInstanceOf(Array);
      expect(response.body.identities.length).toBeGreaterThan(0);
      
      const identity = response.body.identities.find((i: any) => i._id === identityId);
      expect(identity).toBeDefined();
      expect(identity.name).toBe('Test Identity NFT');
    });

    it('Step 6: Get identity holders (should be empty initially)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/identities/${identityId}/holders`)
        .expect(200);

      expect(response.body).toHaveProperty('holders');
      expect(response.body.holders).toBeInstanceOf(Array);
      expect(response.body.holders.length).toBe(0);
      expect(response.body.totalHolders).toBe(0);
    });

    it('Step 7: Update identity details', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/identities/${identityId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          description: 'Updated description for test identity',
          price: '1000000000000000000', // 1 ETH in wei
        })
        .expect(200);

      expect(response.body.description).toBe('Updated description for test identity');
      expect(response.body.price).toBe('1000000000000000000');
    });

    it('Step 8: Verify organization analytics include the identity', async () => {
      const response = await request(app.getHttpServer())
        .get(`/analytics/organizations/${organizationId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('totalIdentities');
      expect(response.body.totalIdentities).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Error Handling', () => {
    it('Should reject identity creation without authentication', async () => {
      await request(app.getHttpServer())
        .post('/identities')
        .send({
          organizationId,
          name: 'Unauthorized Identity',
          description: 'Should fail',
        })
        .expect(401);
    });

    it('Should reject identity creation for non-existent organization', async () => {
      await request(app.getHttpServer())
        .post('/identities')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          organizationId: '507f1f77bcf86cd799439011', // Non-existent ID
          name: 'Invalid Org Identity',
          description: 'Should fail',
        })
        .expect(404);
    });

    it('Should reject accessing private identity without permission', async () => {
      // Create a private identity
      const createResponse = await request(app.getHttpServer())
        .post('/identities')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          organizationId,
          name: 'Private Identity',
          description: 'Private test identity',
          imageUrl: 'https://example.com/private.png',
          type: 'standard',
          visibility: 'private',
          tokenStandard: 'ERC721',
        })
        .expect(201);

      const privateIdentityId = createResponse.body._id;

      // Try to access without authentication
      await request(app.getHttpServer())
        .get(`/identities/${privateIdentityId}`)
        .expect(403);
    });
  });
});
