import { Injectable } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SubmitKycDto } from './dto/submit-kyc.dto';

@Injectable()
export class VerificationService {
  constructor(
    private usersService: UsersService,
    private organizationsService: OrganizationsService,
    private notificationsService: NotificationsService,
  ) {}

  async submitKyc(userId: string, submitKycDto: SubmitKycDto): Promise<any> {
    // Update user with KYC data and set status to pending_review
    const user = await this.usersService.updateKycData(userId, {
      kycStatus: 'pending_review',
      kycData: submitKycDto,
      kycSubmittedAt: new Date(),
    });

    // Create notification for user
    await this.notificationsService.create(
      userId,
      'info',
      'KYC Submitted',
      'Your KYC verification has been submitted and is under review. We will notify you once the review is complete.',
      '/dashboard/verification',
      'kyc',
      userId,
    );

    return {
      message: 'KYC submission successful',
      status: 'pending_review',
      user,
    };
  }

  async reviewKyc(
    userId: string,
    status: 'approved' | 'rejected',
    reason?: string,
  ): Promise<any> {
    // Update KYC status
    const user = await this.usersService.updateKycStatus(userId, status);

    // Create notification for user
    const notificationTitle =
      status === 'approved' ? 'KYC Approved' : 'KYC Rejected';
    const notificationMessage =
      status === 'approved'
        ? 'Your KYC verification has been approved. You can now access all platform features.'
        : `Your KYC verification has been rejected. ${reason || 'Please contact support for more information.'}`;

    await this.notificationsService.create(
      userId,
      status === 'approved' ? 'success' : 'error',
      notificationTitle,
      notificationMessage,
      '/profile/kyc',
      'kyc',
      userId,
    );

    return {
      user,
      notification: {
        title: notificationTitle,
        message: notificationMessage,
      },
    };
  }

  async reviewKyb(
    organizationId: string,
    status: 'approved' | 'rejected',
    reason?: string,
  ): Promise<any> {
    // Update KYB status
    const organization = await this.organizationsService.updateKybStatus(
      organizationId,
      status,
    );

    // Create notification for organization owner
    const notificationTitle =
      status === 'approved' ? 'KYB Approved' : 'KYB Rejected';
    const notificationMessage =
      status === 'approved'
        ? 'Your organization verification has been approved. You can now issue credentials.'
        : `Your organization verification has been rejected. ${reason || 'Please contact support for more information.'}`;

    await this.notificationsService.create(
      organization.ownerUserId.toString(),
      status === 'approved' ? 'success' : 'error',
      notificationTitle,
      notificationMessage,
      `/organizations/${organizationId}/kyb`,
      'kyb',
      organizationId,
    );

    return {
      organization,
      notification: {
        title: notificationTitle,
        message: notificationMessage,
      },
    };
  }

  async getPendingKycSubmissions(
    page: number = 1,
    limit: number = 20,
  ): Promise<any> {
    // Query users with kycStatus === 'pending_review'
    const users = await this.usersService.findByKycStatus('pending_review', page, limit);
    
    return {
      submissions: users.users,
      total: users.total,
      page: users.page,
      totalPages: users.totalPages,
    };
  }

  async getVerificationStats(): Promise<any> {
    // Get counts for different statuses
    const [pendingKyc, pendingKyb, approvedKyc, approvedKyb, approvedTodayKyc, approvedTodayKyb] = await Promise.all([
      this.usersService.countByKycStatus('pending_review'),
      this.organizationsService.countByKybStatus('pending'),
      this.usersService.countByKycStatus('approved'),
      this.organizationsService.countByKybStatus('approved'),
      this.usersService.countApprovedToday(),
      this.organizationsService.countApprovedToday(),
    ]);

    return {
      pendingKyc,
      pendingKyb,
      approvedToday: approvedTodayKyc + approvedTodayKyb,
      totalVerified: approvedKyc + approvedKyb,
    };
  }

  async getPendingKybSubmissions(
    page: number = 1,
    limit: number = 20,
  ): Promise<any> {
    // Query organizations with kybStatus === 'pending'
    const organizations = await this.organizationsService.findPendingKyb(page, limit);
    
    return {
      organizations: organizations.organizations,
      total: organizations.total,
      page: organizations.page,
      totalPages: organizations.totalPages,
    };
  }
}
