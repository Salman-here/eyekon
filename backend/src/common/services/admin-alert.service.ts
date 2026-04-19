import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AlertData {
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  message: string;
  metadata?: Record<string, any>;
  timestamp?: Date;
}

/**
 * Service for sending alerts to administrators
 * Supports multiple channels: Email, Slack, Console Logging
 */
@Injectable()
export class AdminAlertService {
  private readonly logger = new Logger(AdminAlertService.name);
  private readonly enableEmail: boolean;
  private readonly enableSlack: boolean;
  private readonly adminEmails: string[];
  private readonly slackWebhookUrl: string | undefined;

  constructor(private configService: ConfigService) {
    this.enableEmail = this.configService.get<string>('ENABLE_ADMIN_EMAIL_ALERTS') === 'true';
    this.enableSlack = this.configService.get<string>('ENABLE_ADMIN_SLACK_ALERTS') === 'true';
    this.adminEmails = (this.configService.get<string>('ADMIN_EMAILS') || '').split(',').filter(Boolean);
    this.slackWebhookUrl = this.configService.get<string>('SLACK_WEBHOOK_URL');

    if (this.enableEmail && this.adminEmails.length === 0) {
      this.logger.warn('Email alerts enabled but no admin emails configured');
    }

    if (this.enableSlack && !this.slackWebhookUrl) {
      this.logger.warn('Slack alerts enabled but no webhook URL configured');
    }
  }

  /**
   * Send alert to administrators
   */
  async sendAlert(alert: AlertData): Promise<void> {
    const timestamp = alert.timestamp || new Date();
    const severityEmoji = this.getSeverityEmoji(alert.severity);

    // Always log to console
    this.logToConsole(alert, severityEmoji, timestamp);

    // Send to configured channels
    const promises: Promise<void>[] = [];

    if (this.enableEmail && this.adminEmails.length > 0) {
      promises.push(this.sendEmailAlert(alert, timestamp));
    }

    if (this.enableSlack && this.slackWebhookUrl) {
      promises.push(this.sendSlackAlert(alert, severityEmoji, timestamp));
    }

    // Wait for all alerts to be sent (don't block on failures)
    await Promise.allSettled(promises);
  }

  /**
   * Log alert to console
   */
  private logToConsole(alert: AlertData, emoji: string, timestamp: Date): void {
    const logMessage = `${emoji} [${alert.severity.toUpperCase()}] ${alert.title}: ${alert.message}`;

    switch (alert.severity) {
      case 'critical':
      case 'high':
        this.logger.error(logMessage, JSON.stringify(alert.metadata || {}, null, 2));
        break;
      case 'medium':
        this.logger.warn(logMessage, JSON.stringify(alert.metadata || {}, null, 2));
        break;
      default:
        this.logger.log(logMessage, JSON.stringify(alert.metadata || {}, null, 2));
    }
  }

  /**
   * Send email alert (placeholder - requires email service integration)
   */
  private async sendEmailAlert(alert: AlertData, timestamp: Date): Promise<void> {
    try {
      // TODO: Integrate with email service (SendGrid, AWS SES, etc.)
      // For now, just log that we would send an email
      this.logger.log(
        `Would send email alert to ${this.adminEmails.join(', ')}: ${alert.title}`,
      );

      // Example implementation with nodemailer:
      /*
      const transporter = nodemailer.createTransporter({
        host: this.configService.get('SMTP_HOST'),
        port: this.configService.get('SMTP_PORT'),
        secure: true,
        auth: {
          user: this.configService.get('SMTP_USER'),
          pass: this.configService.get('SMTP_PASS'),
        },
      });

      await transporter.sendMail({
        from: this.configService.get('SMTP_FROM'),
        to: this.adminEmails.join(','),
        subject: `[${alert.severity.toUpperCase()}] ${alert.title}`,
        html: this.formatEmailHtml(alert, timestamp),
      });
      */
    } catch (error) {
      this.logger.error(`Failed to send email alert: ${error.message}`);
    }
  }

  /**
   * Send Slack alert
   */
  private async sendSlackAlert(
    alert: AlertData,
    emoji: string,
    timestamp: Date,
  ): Promise<void> {
    if (!this.slackWebhookUrl) {
      return;
    }

    try {
      const color = this.getSeverityColor(alert.severity);
      
      const payload = {
        text: `${emoji} *${alert.title}*`,
        attachments: [
          {
            color,
            fields: [
              {
                title: 'Severity',
                value: alert.severity.toUpperCase(),
                short: true,
              },
              {
                title: 'Time',
                value: timestamp.toISOString(),
                short: true,
              },
              {
                title: 'Message',
                value: alert.message,
                short: false,
              },
            ],
            footer: 'Eyekon Platform',
            ts: Math.floor(timestamp.getTime() / 1000),
          },
        ],
      };

      // Add metadata if present
      if (alert.metadata && Object.keys(alert.metadata).length > 0) {
        payload.attachments[0].fields.push({
          title: 'Details',
          value: '```' + JSON.stringify(alert.metadata, null, 2) + '```',
          short: false,
        });
      }

      const response = await fetch(this.slackWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`Slack API returned ${response.status}`);
      }

      this.logger.log(`Slack alert sent successfully: ${alert.title}`);
    } catch (error) {
      this.logger.error(`Failed to send Slack alert: ${error.message}`);
    }
  }

  /**
   * Get emoji for severity level
   */
  private getSeverityEmoji(severity: string): string {
    switch (severity) {
      case 'critical':
        return '🚨';
      case 'high':
        return '⚠️';
      case 'medium':
        return '⚡';
      case 'low':
        return 'ℹ️';
      default:
        return '📢';
    }
  }

  /**
   * Get color for severity level (for Slack)
   */
  private getSeverityColor(severity: string): string {
    switch (severity) {
      case 'critical':
        return 'danger'; // Red
      case 'high':
        return 'warning'; // Orange
      case 'medium':
        return '#FFA500'; // Yellow
      case 'low':
        return 'good'; // Green
      default:
        return '#808080'; // Gray
    }
  }

  /**
   * Format email HTML (placeholder)
   */
  private formatEmailHtml(alert: AlertData, timestamp: Date): string {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background-color: ${this.getSeverityColor(alert.severity)}; color: white; padding: 15px; border-radius: 5px; }
            .content { padding: 20px; background-color: #f9f9f9; border-radius: 5px; margin-top: 10px; }
            .metadata { background-color: #e9e9e9; padding: 10px; border-radius: 3px; margin-top: 10px; }
            .footer { margin-top: 20px; font-size: 12px; color: #666; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h2>${this.getSeverityEmoji(alert.severity)} ${alert.title}</h2>
              <p>Severity: ${alert.severity.toUpperCase()}</p>
            </div>
            <div class="content">
              <p><strong>Message:</strong></p>
              <p>${alert.message}</p>
              ${alert.metadata ? `
                <div class="metadata">
                  <p><strong>Details:</strong></p>
                  <pre>${JSON.stringify(alert.metadata, null, 2)}</pre>
                </div>
              ` : ''}
            </div>
            <div class="footer">
              <p>Time: ${timestamp.toISOString()}</p>
              <p>Eyekon Platform - Automated Alert</p>
            </div>
          </div>
        </body>
      </html>
    `;
  }

  /**
   * Send blockchain sync discrepancy alert
   */
  async sendBlockchainSyncAlert(discrepancies: Array<{
    type: string;
    description: string;
    severity: 'low' | 'medium' | 'high';
  }>): Promise<void> {
    const highSeverity = discrepancies.filter((d) => d.severity === 'high');
    
    if (highSeverity.length === 0) {
      return;
    }

    await this.sendAlert({
      severity: 'high',
      title: 'Blockchain Sync Discrepancies Detected',
      message: `${highSeverity.length} high severity discrepancies found during blockchain consistency check`,
      metadata: {
        totalDiscrepancies: discrepancies.length,
        highSeverityCount: highSeverity.length,
        discrepancies: highSeverity.slice(0, 5), // First 5 for brevity
      },
    });
  }

  /**
   * Send system error alert
   */
  async sendSystemErrorAlert(
    component: string,
    error: Error,
    context?: Record<string, any>,
  ): Promise<void> {
    await this.sendAlert({
      severity: 'critical',
      title: `System Error in ${component}`,
      message: error.message,
      metadata: {
        component,
        error: error.stack,
        ...context,
      },
    });
  }
}
