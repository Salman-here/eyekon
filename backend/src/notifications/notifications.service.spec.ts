import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as fc from 'fast-check';

import { NotificationsService } from './notifications.service';
import {
  Notification,
  NotificationDocument,
} from './schemas/notification.schema';

// Helper to generate valid MongoDB ObjectId strings
const objectIdArbitrary = () =>
  fc
    .array(fc.integer({ min: 0, max: 15 }), { minLength: 24, maxLength: 24 })
    .map((arr) => arr.map((n) => n.toString(16)).join(''));

describe('NotificationsService - Property-Based Tests', () => {
  let service: NotificationsService;
  let notificationModel: any;

  beforeEach(async () => {
    // Create a mock model
    const mockModel = jest.fn().mockImplementation((data) => {
      return {
        ...data,
        _id: new Types.ObjectId(),
        isRead: false,
        readAt: null,
        createdAt: new Date(),
        save: jest.fn().mockResolvedValue({
          ...data,
          _id: new Types.ObjectId(),
          isRead: false,
          readAt: null,
          createdAt: new Date(),
        }),
      };
    });

    mockModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });
    mockModel.countDocuments = jest.fn().mockResolvedValue(0);
    mockModel.findByIdAndUpdate = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    mockModel.updateMany = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    });
    mockModel.findByIdAndDelete = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: getModelToken(Notification.name),
          useValue: mockModel,
        },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
    notificationModel = module.get(getModelToken(Notification.name));
  });

  describe('Property 32: Notification read status update', () => {
    /**
     * Property: Notifications should be marked as read with timestamp
     * 
     * This property validates Requirement 11.7:
     * "WHEN a user marks a notification as read, THE Backend_API SHALL
     * update the read status and timestamp"
     * 
     * **Validates: Requirements 11.7**
     */
    it('should mark notification as read with timestamp', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            notificationId: objectIdArbitrary(),
          }),
          async ({ notificationId }) => {
            // Mock notification update
            const mockNotification = {
              _id: new Types.ObjectId(notificationId),
              isRead: true,
              readAt: new Date(),
              userId: new Types.ObjectId(),
              type: 'info',
              title: 'Test Notification',
              message: 'Test message',
            };

            jest.spyOn(notificationModel, 'findByIdAndUpdate').mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockNotification),
            });

            // Mark as read
            const result = await service.markAsRead(notificationId);

            // Property: Notification should be marked as read
            expect(result.isRead).toBe(true);

            // Property: Read timestamp should be set
            expect(result.readAt).toBeDefined();
            expect(result.readAt).toBeInstanceOf(Date);

            // Verify the update was called with correct parameters
            expect(notificationModel.findByIdAndUpdate).toHaveBeenCalledWith(
              notificationId,
              expect.objectContaining({
                isRead: true,
                readAt: expect.any(Date),
              }),
              { new: true },
            );
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should mark all notifications as read for a user', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            userId: objectIdArbitrary(),
            unreadCount: fc.integer({ min: 0, max: 50 }),
          }),
          async ({ userId, unreadCount }) => {
            // Mock bulk update
            jest.spyOn(notificationModel, 'updateMany').mockReturnValue({
              exec: jest
                .fn()
                .mockResolvedValue({ modifiedCount: unreadCount }),
            });

            // Mark all as read
            const result = await service.markAllAsRead(userId);

            // Property: Should return count of updated notifications
            expect(result.updatedCount).toBe(unreadCount);

            // Verify the update was called with correct query
            expect(notificationModel.updateMany).toHaveBeenCalledWith(
              expect.objectContaining({
                userId: expect.any(Types.ObjectId),
                isRead: false,
              }),
              expect.objectContaining({
                isRead: true,
                readAt: expect.any(Date),
              }),
            );
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should preserve notification data when marking as read', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            notificationId: objectIdArbitrary(),
            userId: objectIdArbitrary(),
            type: fc.constantFrom('info', 'success', 'warning', 'error'),
            title: fc.string({ minLength: 5, maxLength: 100 }),
            message: fc.string({ minLength: 10, maxLength: 500 }),
          }),
          async ({ notificationId, userId, type, title, message }) => {
            // Mock notification with all data
            const mockNotification = {
              _id: new Types.ObjectId(notificationId),
              userId: new Types.ObjectId(userId),
              type,
              title,
              message,
              isRead: true,
              readAt: new Date(),
              createdAt: new Date(),
            };

            jest.spyOn(notificationModel, 'findByIdAndUpdate').mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockNotification),
            });

            // Mark as read
            const result = await service.markAsRead(notificationId);

            // Property: All original data should be preserved
            expect(result.type).toBe(type);
            expect(result.title).toBe(title);
            expect(result.message).toBe(message);
            expect(result.userId).toBeDefined();

            // Property: Read status should be updated
            expect(result.isRead).toBe(true);
            expect(result.readAt).toBeDefined();
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Property: Notification creation', () => {
    /**
     * Property: Notifications should be created with all required fields
     */
    it('should create notification with all fields', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            userId: objectIdArbitrary(),
            type: fc.constantFrom('info', 'success', 'warning', 'error'),
            title: fc.string({ minLength: 5, maxLength: 100 }),
            message: fc.string({ minLength: 10, maxLength: 500 }),
            actionUrl: fc.option(fc.webUrl(), { nil: undefined }),
            relatedEntityType: fc.option(
              fc.constantFrom('identity', 'credential', 'organization'),
              { nil: undefined },
            ),
            relatedEntityId: fc.option(objectIdArbitrary(), { nil: undefined }),
          }),
          async ({
            userId,
            type,
            title,
            message,
            actionUrl,
            relatedEntityType,
            relatedEntityId,
          }) => {
            // Create notification
            const result = await service.create({
              userId,
              type,
              title,
              message,
              actionUrl,
              relatedEntityType,
              relatedEntityId,
            });

            // Property: All fields should be preserved
            expect(result.type).toBe(type);
            expect(result.title).toBe(title);
            expect(result.message).toBe(message);

            // Property: Notification should be unread by default
            expect(result.isRead).toBe(false);
            expect(result.readAt).toBeNull();

            // Property: Optional fields should be preserved if provided
            if (actionUrl) {
              expect(result.actionUrl).toBe(actionUrl);
            }
            if (relatedEntityType) {
              expect(result.relatedEntityType).toBe(relatedEntityType);
            }
            if (relatedEntityId) {
              expect(result.relatedEntityId).toBeDefined();
            }

            // Property: Timestamp should be set
            expect(result.createdAt).toBeDefined();
            expect(result.createdAt).toBeInstanceOf(Date);
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should support both parameter styles for creation', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            userId: objectIdArbitrary(),
            type: fc.constantFrom('info', 'success', 'warning', 'error'),
            title: fc.string({ minLength: 5, maxLength: 100 }),
            message: fc.string({ minLength: 10, maxLength: 500 }),
          }),
          async ({ userId, type, title, message }) => {
            // Create notification with individual parameters
            const result1 = await service.create(
              userId,
              type,
              title,
              message,
            );

            // Create notification with object parameter
            const result2 = await service.create({
              userId,
              type,
              title,
              message,
            });

            // Property: Both styles should produce equivalent results
            expect(result1.type).toBe(type);
            expect(result2.type).toBe(type);
            expect(result1.title).toBe(title);
            expect(result2.title).toBe(title);
            expect(result1.message).toBe(message);
            expect(result2.message).toBe(message);
          },
        ),
        { numRuns: 30 },
      );
    });
  });

  describe('Property: Notification filtering and pagination', () => {
    /**
     * Property: Notifications should be filtered and paginated correctly
     */
    it('should filter unread notifications correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            userId: objectIdArbitrary(),
            totalNotifications: fc.integer({ min: 0, max: 50 }),
            unreadCount: fc.integer({ min: 0, max: 30 }),
          }).chain(({ userId, totalNotifications, unreadCount }) =>
            fc.record({
              userId: fc.constant(userId),
              totalNotifications: fc.constant(totalNotifications),
              unreadCount: fc.constant(Math.min(unreadCount, totalNotifications)),
            }),
          ),
          async ({ userId, totalNotifications, unreadCount }) => {
            // Mock notifications
            const mockNotifications = Array.from(
              { length: Math.min(unreadCount, 20) },
              (_, i) => ({
                _id: new Types.ObjectId(),
                userId: new Types.ObjectId(userId),
                type: 'info',
                title: `Notification ${i}`,
                message: `Message ${i}`,
                isRead: false,
                createdAt: new Date(),
              }),
            );

            jest.spyOn(notificationModel, 'find').mockReturnValue({
              sort: jest.fn().mockReturnThis(),
              skip: jest.fn().mockReturnThis(),
              limit: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockNotifications),
            });

            jest
              .spyOn(notificationModel, 'countDocuments')
              .mockImplementation((query: any) => {
                if (query.isRead === false) {
                  return Promise.resolve(unreadCount);
                }
                return Promise.resolve(totalNotifications);
              });

            // Get unread notifications
            const result = await service.findByUser(userId, 1, 20, true);

            // Property: Should return only unread notifications
            expect(result.unreadCount).toBe(unreadCount);

            // Property: Total should reflect filtered count
            expect(result.total).toBe(unreadCount);

            // Property: Returned notifications should not exceed limit
            expect(result.notifications.length).toBeLessThanOrEqual(20);

            // Verify the query included isRead filter
            expect(notificationModel.find).toHaveBeenCalledWith(
              expect.objectContaining({
                isRead: false,
              }),
            );
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should paginate notifications correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            userId: objectIdArbitrary(),
            totalNotifications: fc.integer({ min: 0, max: 100 }),
            page: fc.integer({ min: 1, max: 10 }),
            limit: fc.integer({ min: 5, max: 50 }),
          }),
          async ({ userId, totalNotifications, page, limit }) => {
            // Calculate expected pagination
            const skip = (page - 1) * limit;
            const expectedCount = Math.min(
              Math.max(0, totalNotifications - skip),
              limit,
            );

            // Mock notifications
            const mockNotifications = Array.from(
              { length: expectedCount },
              (_, i) => ({
                _id: new Types.ObjectId(),
                userId: new Types.ObjectId(userId),
                type: 'info',
                title: `Notification ${skip + i}`,
                message: `Message ${skip + i}`,
                isRead: false,
                createdAt: new Date(),
              }),
            );

            jest.spyOn(notificationModel, 'find').mockReturnValue({
              sort: jest.fn().mockReturnThis(),
              skip: jest.fn().mockReturnThis(),
              limit: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockNotifications),
            });

            jest
              .spyOn(notificationModel, 'countDocuments')
              .mockResolvedValue(totalNotifications);

            // Get paginated notifications
            const result = await service.findByUser(userId, page, limit, false);

            // Property: Page number should match request
            expect(result.page).toBe(page);

            // Property: Total should match total notifications
            expect(result.total).toBe(totalNotifications);

            // Property: Total pages should be calculated correctly
            const expectedTotalPages = Math.ceil(totalNotifications / limit);
            expect(result.totalPages).toBe(expectedTotalPages);

            // Property: Returned count should not exceed limit
            expect(result.notifications.length).toBeLessThanOrEqual(limit);

            // Property: If page is within range, should return expected count
            if (skip < totalNotifications) {
              expect(result.notifications.length).toBe(expectedCount);
            } else {
              expect(result.notifications.length).toBe(0);
            }
          },
        ),
        { numRuns: 50 },
      );
    });
  });
});
