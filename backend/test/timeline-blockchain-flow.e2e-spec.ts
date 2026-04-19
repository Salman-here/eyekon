import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { Connection } from 'mongoose';
import { getConnectionToken } from '@nestjs/mongoose';
import { Web3Service } from '../src/web3/web3.service';
import { BlockchainSyncService } from '../src/blockchain-sync/blockchain-sync.service';

describe('Timeline Blockchain Flow (e2e)', () => {
  let app: INestApplication;
  let connection: Connection;
  let web3Service: Web3Service;
  let blockchainSyncService: BlockchainSyncService;
  let authToken: string;
  let userId: string;
  let organizationId: string;
  let timelineId: string;
  let identityId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    connection = moduleFixture.get<Connection>(getConnectionToken());
    web3Service = moduleFixture.get<Web3Service>(Web3Service);
    blockchainSyncService = moduleFixture.get<BlockchainSyncService>(
      BlockchainSyncService,
    );

    // Clean up database
    await connection.dropDatabase();

    // Register and login user
    const registerResponse = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'timeline-test@example.com',
        password: 'Password123!',
        name: 'Timeline Test User',
      });

    authToken = registerResponse.body.access_token;
    userId = registerResponse.body.user._id;

    // Create organization
    const orgResponse = await request(app.getHttpServer())
      .post('/organizations')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Timeline Test Org',
        description: 'Organization for timeline testing',
        type: 'creator',
      });

    organizationId = orgResponse.body._id;

    // Create identity for chapters
    const identityResponse = await request(app.getHttpServer())
      .post('/identities')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Test Identity',
        description: 'Identity for timeline chapters',
        organizationId,
        price: '0.1',
        maxSupply: 100,
      });

    identityId = identityResponse.body._id;
  });

  afterAll(async () => {
    await connection.dropDatabase();
    await app.close();
  });

  describe('Timeline Creation Flow', () => {
    it('should create timeline in database', async () => {
      const response = await request(app.getHttpServer())
        .post('/timelines')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Test Timeline',
          description: 'A test timeline for e2e testing',
          organizationId,
          totalChapters: 3,
          holderDiscount: 10,
        })
        .expect(201);

      expect(response.body).toHaveProperty('_id');
      expect(response.body.name).toBe('Test Timeline');
      expect(response.body.blockchainSyncStatus).toBe('not_created');
      expect(response.body.totalChapters).toBe(3);

      timelineId = response.body._id;
    });

    it('should create timeline on blockchain', async () => {
      const response = await request(app.getHttpServer())
        .post(`/timelines/${timelineId}/blockchain`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('transactionHash');
      expect(response.body).toHaveProperty('timeline');
      expect(response.body.timeline.blockchainSyncStatus).toBe('pending');

      // Wait for blockchain confirmation
      await new Promise((resolve) => setTimeout(resolve, 15000));
    });

    it('should sync timeline from blockchain event', async () => {
      // Trigger manual sync
      await blockchainSyncService.syncTimelineEvents();

      const response = await request(app.getHttpServer())
        .get(`/timelines/${timelineId}/blockchain-status`)
        .expect(200);

      expect(response.body.isOnBlockchain).toBe(true);
      expect(response.body.syncStatus).toBe('synced');
      expect(response.body).toHaveProperty('blockchainTimelineId');
      expect(response.body.canAddChapters).toBe(true);
    });
  });

  describe('Chapter Addition Flow', () => {
    it('should add chapter to timeline on blockchain', async () => {
      const response = await request(app.getHttpServer())
        .post(`/timelines/${timelineId}/chapters/blockchain`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          identityId,
          chapterNumber: 1,
          requiresPrevious: false,
        })
        .expect(200);

      expect(response.body).toHaveProperty('transactionHash');
      expect(response.body.message).toContain('Chapter added');

      // Wait for blockchain confirmation
      await new Promise((resolve) => setTimeout(resolve, 15000));
    });

    it('should add second chapter requiring previous', async () => {
      const response = await request(app.getHttpServer())
        .post(`/timelines/${timelineId}/chapters/blockchain`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          identityId,
          chapterNumber: 2,
          requiresPrevious: true,
        })
        .expect(200);

      expect(response.body).toHaveProperty('transactionHash');

      // Wait for blockchain confirmation
      await new Promise((resolve) => setTimeout(resolve, 15000));
    });

    it('should fail to add chapter with invalid number', async () => {
      await request(app.getHttpServer())
        .post(`/timelines/${timelineId}/chapters/blockchain`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          identityId,
          chapterNumber: 10, // Exceeds totalChapters
          requiresPrevious: false,
        })
        .expect(400);
    });
  });

  describe('Timeline Update Flow', () => {
    it('should update timeline on blockchain', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/timelines/${timelineId}/blockchain`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Updated Timeline Name',
          description: 'Updated description',
        })
        .expect(200);

      expect(response.body).toHaveProperty('transactionHash');
      expect(response.body.timeline.name).toBe('Updated Timeline Name');

      // Wait for blockchain confirmation
      await new Promise((resolve) => setTimeout(resolve, 15000));
    });
  });

  describe('User Progress Tracking', () => {
    it('should get user progress in timeline', async () => {
      const userAddress = await web3Service.getDefaultAccount();

      const response = await request(app.getHttpServer())
        .get(`/timelines/${timelineId}/progress/${userAddress}`)
        .expect(200);

      expect(response.body).toHaveProperty('completedChapters');
      expect(response.body).toHaveProperty('isComplete');
      expect(response.body).toHaveProperty('totalChapters');
      expect(Array.isArray(response.body.completedChapters)).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should handle blockchain creation for non-existent timeline', async () => {
      await request(app.getHttpServer())
        .post('/timelines/000000000000000000000000/blockchain')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });

    it('should prevent duplicate blockchain creation', async () => {
      // Try to create on blockchain again
      const response = await request(app.getHttpServer())
        .post(`/timelines/${timelineId}/blockchain`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      expect(response.body.message).toContain('already');
    });

    it('should handle unauthorized timeline creation', async () => {
      // Create timeline with different user
      const newUserResponse = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'unauthorized@example.com',
          password: 'Password123!',
          name: 'Unauthorized User',
        });

      const unauthorizedToken = newUserResponse.body.access_token;

      await request(app.getHttpServer())
        .post(`/timelines/${timelineId}/blockchain`)
        .set('Authorization', `Bearer ${unauthorizedToken}`)
        .expect(403);
    });
  });
});
