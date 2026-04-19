import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { getModelToken } from '@nestjs/mongoose';
import { User } from '../src/auth/schemas/user.schema';
import { Organization } from '../src/organizations/schemas/organization.schema';

describe('Organization and Verification E2E Tests', () => {
  let app: INestApplication<App>;
  let userModel: any;
  let organizationModel: any;
  let authToken: string;
  let userId: string;
  let organizationId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    userModel = moduleFixture.get(getModelToken(User.name));
    organizationModel = moduleFixture.get(getModelToken(Organization.name));

    // Create a test user
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'org-test@example.com',
        password: 'SecurePassword123!',
        name: 'Organization Test User',
      });

    authToken = response.body.accessToken;
    userId = response.body.user._id;
  });

  afterAll(async () => {
    // Cleanup test data
    if (userModel) {
      await userModel.deleteMany({ email: /org-test.*@example\.com/ });
    }
    if (organizationModel) {
      await organizationModel.deleteMany({ name: /Test Organization/ });
    }
    await app.close();
  });

  describe('Organization Management', () => {
    it('should create a new organization', async () => {
      const response = await request(app.getHttpServer())
        .post('/organizations')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Test Organization',
          description: 'A test organization for e2e testing',
          website: 'https://test-org.example.com',
        })
        .expect(201);

      expect(response.body).toHaveProperty('_id');
      expect(response.body.name).toBe('Test Organization');
      expect(response.body.owner.toString()).toBe(userId);
      expect(response.body.kybStatus).toBe('not_submitted');

      organizationId = response.body._id;
    });

    it('should get organization details', async () => {
      const response = await request(app.getHttpServer())
        .get(`/organizations/${organizationId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.name).toBe('Test Organization');
      expect(response.body.owner.toString()).toBe(userId);
    });

    it('should update organization', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/organizations/${organizationId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          description: 'Updated description',
        })
        .expect(200);

      expect(response.body.description).toBe('Updated description');
    });

    it('should list user organizations', async () => {
      const response = await request(app.getHttpServer())
        .get('/organizations')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);
      expect(response.body[0].name).toBe('Test Organization');
    });
  });

  describe('KYC Workflow', () => {
    it('should submit KYC for user', async () => {
      const response = await request(app.getHttpServer())
        .post(`/users/${userId}/kyc`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          firstName: 'Test',
          lastName: 'User',
          dateOfBirth: '1990-01-01',
          country: 'US',
          documentType: 'passport',
          documentNumber: 'ABC123456',
        })
        .expect(201);

      expect(response.body.kycStatus).toBe('pending');
      expect(response.body.kycSubmittedAt).toBeDefined();
    });

    it('should get KYC status', async () => {
      const response = await request(app.getHttpServer())
        .get(`/users/${userId}/kyc-status`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.status).toBe('pending');
      expect(response.body.submittedAt).toBeDefined();
    });

    it('should prevent duplicate KYC submission', async () => {
      await request(app.getHttpServer())
        .post(`/users/${userId}/kyc`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          firstName: 'Test',
          lastName: 'User',
          dateOfBirth: '1990-01-01',
          country: 'US',
          documentType: 'passport',
          documentNumber: 'ABC123456',
        })
        .expect(400);
    });
  });

  describe('KYB Workflow', () => {
    it('should submit KYB for organization', async () => {
      const response = await request(app.getHttpServer())
        .post(`/organizations/${organizationId}/kyb`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          legalName: 'Test Organization LLC',
          registrationNumber: 'REG123456',
          country: 'US',
          address: '123 Test Street',
          city: 'Test City',
          postalCode: '12345',
          taxId: 'TAX123456',
        })
        .expect(201);

      expect(response.body.kybStatus).toBe('pending');
      expect(response.body.kybSubmittedAt).toBeDefined();
    });

    it('should get KYB status', async () => {
      const response = await request(app.getHttpServer())
        .get(`/organizations/${organizationId}/kyb-status`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.status).toBe('pending');
      expect(response.body.submittedAt).toBeDefined();
    });

    it('should prevent duplicate KYB submission', async () => {
      await request(app.getHttpServer())
        .post(`/organizations/${organizationId}/kyb`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          legalName: 'Test Organization LLC',
          registrationNumber: 'REG123456',
          country: 'US',
          address: '123 Test Street',
          city: 'Test City',
          postalCode: '12345',
          taxId: 'TAX123456',
        })
        .expect(400);
    });
  });

  describe('Organization Team Management', () => {
    let memberUserId: string;
    let memberAuthToken: string;

    beforeAll(async () => {
      // Create a member user
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'org-member@example.com',
          password: 'SecurePassword123!',
          name: 'Organization Member',
        });

      memberAuthToken = response.body.accessToken;
      memberUserId = response.body.user._id;
    });

    it('should add a team member', async () => {
      const response = await request(app.getHttpServer())
        .post(`/organizations/${organizationId}/members`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          userId: memberUserId,
          role: 'member',
        })
        .expect(201);

      expect(response.body.members).toBeDefined();
      expect(response.body.members.some((m: any) => m.user.toString() === memberUserId)).toBe(true);
    });

    it('should update member role', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/organizations/${organizationId}/members/${memberUserId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          role: 'admin',
        })
        .expect(200);

      const member = response.body.members.find((m: any) => m.user.toString() === memberUserId);
      expect(member.role).toBe('admin');
    });

    it('should remove a team member', async () => {
      const response = await request(app.getHttpServer())
        .delete(`/organizations/${organizationId}/members/${memberUserId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.members.some((m: any) => m.user.toString() === memberUserId)).toBe(false);
    });
  });
});
