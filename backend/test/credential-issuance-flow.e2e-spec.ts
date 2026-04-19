import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { Connection } from 'mongoose';
import { getConnectionToken } from '@nestjs/mongoose';

describe('Credential Issuance Flow (e2e)', () => {
  let app: INestApplication;
  let connection: Connection;
  let issuerToken: string;
  let recipientToken: string;
  let issuerUserId: string;
  let recipientUserId: string;
  let organizationId: string;
  let credentialTypeId: string;
  let credentialId: string;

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

  describe('Complete Credential Issuance Flow', () => {
    it('Step 1: Register issuer organization', async () => {
      // Register issuer user
      const issuerResponse = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'issuer@example.com',
          password: 'SecurePass123!',
          name: 'Credential Issuer',
        })
        .expect(201);

      issuerToken = issuerResponse.body.access_token;
      issuerUserId = issuerResponse.body.user._id;

      // Create organization
      const orgResponse = await request(app.getHttpServer())
        .post('/organizations')
        .set('Authorization', `Bearer ${issuerToken}`)
        .send({
          name: 'Issuing Organization',
          description: 'Organization that issues credentials',
          website: 'https://issuer.org',
        })
        .expect(201);

      organizationId = orgResponse.body._id;
    });

    it('Step 2: Register recipient user', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'recipient@example.com',
          password: 'SecurePass123!',
          name: 'Credential Recipient',
        })
        .expect(201);

      recipientToken = response.body.access_token;
      recipientUserId = response.body.user._id;
    });

    it('Step 3: Create a credential type', async () => {
      const response = await request(app.getHttpServer())
        .post('/credentials/types')
        .set('Authorization', `Bearer ${issuerToken}`)
        .send({
          organizationId,
          name: 'Test Certification',
          description: 'A test certification credential',
          schema: {
            properties: {
              level: { type: 'string' },
              score: { type: 'number' },
              completedAt: { type: 'string', format: 'date' },
            },
            required: ['level', 'score'],
          },
          transferable: false,
        })
        .expect(201);

      expect(response.body).toHaveProperty('_id');
      expect(response.body.name).toBe('Test Certification');
      expect(response.body.transferable).toBe(false);
      
      credentialTypeId = response.body._id;
    });

    it('Step 4: Issue a credential to recipient', async () => {
      const response = await request(app.getHttpServer())
        .post('/credentials/issue')
        .set('Authorization', `Bearer ${issuerToken}`)
        .send({
          credentialTypeId,
          recipientUserId,
          recipientAddress: '0x1234567890123456789012345678901234567890',
          data: {
            level: 'Advanced',
            score: 95,
            completedAt: '2026-01-24',
          },
          expiresInDays: 365,
        })
        .expect(201);

      expect(response.body).toHaveProperty('_id');
      expect(response.body).toHaveProperty('attestationId');
      expect(response.body.status).toBe('active');
      expect(response.body.recipientUserId).toBe(recipientUserId);
      
      credentialId = response.body._id;
    });

    it('Step 5: Verify credential is valid', async () => {
      const response = await request(app.getHttpServer())
        .post('/credentials/verify')
        .send({
          credentialId,
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
      expect(response.body.status).toBe('active');
      expect(response.body).toHaveProperty('issuer');
      expect(response.body).toHaveProperty('recipient');
    });

    it('Step 6: Recipient can view their credentials', async () => {
      const response = await request(app.getHttpServer())
        .get('/credentials')
        .set('Authorization', `Bearer ${recipientToken}`)
        .query({ recipientUserId })
        .expect(200);

      expect(response.body).toHaveProperty('credentials');
      expect(response.body.credentials).toBeInstanceOf(Array);
      expect(response.body.credentials.length).toBeGreaterThan(0);
      
      const credential = response.body.credentials.find((c: any) => c._id === credentialId);
      expect(credential).toBeDefined();
      expect(credential.status).toBe('active');
    });

    it('Step 7: Get credential details', async () => {
      const response = await request(app.getHttpServer())
        .get(`/credentials/${credentialId}`)
        .set('Authorization', `Bearer ${recipientToken}`)
        .expect(200);

      expect(response.body._id).toBe(credentialId);
      expect(response.body.data.level).toBe('Advanced');
      expect(response.body.data.score).toBe(95);
    });

    it('Step 8: Revoke the credential', async () => {
      const response = await request(app.getHttpServer())
        .post(`/credentials/${credentialId}/revoke`)
        .set('Authorization', `Bearer ${issuerToken}`)
        .send({
          reason: 'Test revocation',
        })
        .expect(200);

      expect(response.body.status).toBe('revoked');
      expect(response.body.revocationReason).toBe('Test revocation');
    });

    it('Step 9: Verify revoked credential is invalid', async () => {
      const response = await request(app.getHttpServer())
        .post('/credentials/verify')
        .send({
          credentialId,
        })
        .expect(200);

      expect(response.body.isValid).toBe(false);
      expect(response.body.status).toBe('revoked');
    });

    it('Step 10: Check organization analytics', async () => {
      const response = await request(app.getHttpServer())
        .get(`/analytics/organizations/${organizationId}`)
        .set('Authorization', `Bearer ${issuerToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('totalCredentialsIssued');
      expect(response.body.totalCredentialsIssued).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Error Handling', () => {
    it('Should reject credential issuance without authorization', async () => {
      await request(app.getHttpServer())
        .post('/credentials/issue')
        .send({
          credentialTypeId,
          recipientUserId,
          recipientAddress: '0x1234567890123456789012345678901234567890',
          data: { level: 'Basic' },
        })
        .expect(401);
    });

    it('Should reject credential revocation by non-issuer', async () => {
      // Create another credential
      const issueResponse = await request(app.getHttpServer())
        .post('/credentials/issue')
        .set('Authorization', `Bearer ${issuerToken}`)
        .send({
          credentialTypeId,
          recipientUserId,
          recipientAddress: '0x1234567890123456789012345678901234567890',
          data: { level: 'Basic', score: 70 },
          expiresInDays: 365,
        })
        .expect(201);

      const newCredentialId = issueResponse.body._id;

      // Try to revoke as recipient
      await request(app.getHttpServer())
        .post(`/credentials/${newCredentialId}/revoke`)
        .set('Authorization', `Bearer ${recipientToken}`)
        .send({
          reason: 'Unauthorized revocation attempt',
        })
        .expect(403);
    });

    it('Should reject transfer of non-transferable credential', async () => {
      // Create a non-transferable credential
      const issueResponse = await request(app.getHttpServer())
        .post('/credentials/issue')
        .set('Authorization', `Bearer ${issuerToken}`)
        .send({
          credentialTypeId,
          recipientUserId,
          recipientAddress: '0x1234567890123456789012345678901234567890',
          data: { level: 'Intermediate', score: 85 },
          expiresInDays: 365,
        })
        .expect(201);

      const nonTransferableId = issueResponse.body._id;

      // Try to transfer
      await request(app.getHttpServer())
        .post(`/credentials/${nonTransferableId}/transfer`)
        .set('Authorization', `Bearer ${recipientToken}`)
        .send({
          newRecipientAddress: '0x9876543210987654321098765432109876543210',
        })
        .expect(400);
    });
  });
});
