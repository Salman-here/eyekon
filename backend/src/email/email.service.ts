import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as brevo from '@getbrevo/brevo';

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly brevoApi: brevo.TransactionalEmailsApi;
  private readonly fromEmail: string;
  private readonly fromName: string;
  private readonly frontendUrl: string;
  private readonly isConfigured: boolean;

  constructor(private configService: ConfigService) {
    const apiKey = this.configService.get<string>('BREVO_API_KEY');
    this.fromEmail = this.configService.get<string>('BREVO_FROM_EMAIL') || 'noreply@example.com';
    this.fromName = this.configService.get<string>('BREVO_FROM_NAME') || 'Eyekon Platform';
    this.frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3001';

    if (apiKey) {
      // Initialize Brevo API
      const apiInstance = new brevo.TransactionalEmailsApi();
      apiInstance.setApiKey(brevo.TransactionalEmailsApiApiKeys.apiKey, apiKey);
      this.brevoApi = apiInstance;
      this.isConfigured = true;
      this.logger.log('Brevo email service initialized');
    } else {
      this.logger.warn('Brevo API key not configured. Email sending will be disabled.');
      this.isConfigured = false;
    }
  }

  /**
   * Send email using Brevo
   */
  async sendEmail(options: EmailOptions): Promise<boolean> {
    if (!this.isConfigured) {
      this.logger.warn('Brevo not initialized. Skipping email send.');
      return false;
    }

    try {
      const sendSmtpEmail = new brevo.SendSmtpEmail();
      sendSmtpEmail.sender = { name: this.fromName, email: this.fromEmail };
      sendSmtpEmail.to = [{ email: options.to }];
      sendSmtpEmail.subject = options.subject;
      sendSmtpEmail.htmlContent = options.html;
      if (options.text) {
        sendSmtpEmail.textContent = options.text;
      }

      const result = await this.brevoApi.sendTransacEmail(sendSmtpEmail);

      this.logger.log(`Email sent successfully to ${options.to}`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to send email to ${options.to}: ${error.message}`, error.stack);
      return false;
    }
  }

  /**
   * Send identity claimed confirmation email
   */
  async sendIdentityClaimedEmail(params: {
    to: string;
    userName: string;
    identityName: string;
    identityImage: string;
    identityDescription: string;
    organizationName: string;
    transactionHash: string;
  }): Promise<boolean> {
    const html = this.getIdentityClaimedTemplate(params);
    
    return this.sendEmail({
      to: params.to,
      subject: `🎉 You've Successfully Claimed ${params.identityName}!`,
      html,
      text: `Congratulations! You've successfully claimed the identity "${params.identityName}" from ${params.organizationName}.`,
    });
  }

  /**
   * Send invite-only identity invitation email
   */
  async sendIdentityInvitationEmail(params: {
    to: string;
    recipientName?: string;
    identityName: string;
    identityImage: string;
    identityDescription: string;
    organizationName: string;
    invitationToken: string;
    expiresAt?: Date;
  }): Promise<boolean> {
    const html = this.getIdentityInvitationTemplate(params);
    
    return this.sendEmail({
      to: params.to,
      subject: `🎁 You're Invited to Claim ${params.identityName}`,
      html,
      text: `You've been invited to claim the exclusive identity "${params.identityName}" from ${params.organizationName}.`,
    });
  }

  /**
   * Send guest purchase confirmation email
   */
  async sendGuestPurchaseEmail(params: {
    to: string;
    identityName: string;
    identityImage: string;
    organizationName: string;
    walletAddress: string;
    transactionHash: string;
  }): Promise<boolean> {
    const html = this.getGuestPurchaseTemplate(params);

    return this.sendEmail({
      to: params.to,
      subject: `✅ Purchase Confirmed - ${params.identityName}`,
      html,
      text: `Your purchase of "${params.identityName}" has been confirmed. Sign up to access your identity!`,
    });
  }

  /**
   * Send welcome email to new users
   */
  async sendWelcomeEmail(params: {
    to: string;
    userName: string;
  }): Promise<boolean> {
    const html = this.getWelcomeEmailTemplate(params);

    return this.sendEmail({
      to: params.to,
      subject: `🎉 Welcome to Eyekon - Your Digital Identity Journey Begins!`,
      html,
      text: `Welcome to Eyekon, ${params.userName}! Start exploring digital identities and credentials on the blockchain.`,
    });
  }

  /**
   * Send identity created confirmation email
   */
  async sendIdentityCreatedEmail(params: {
    to: string;
    userName: string;
    identityName: string;
    identityImage: string;
    identityDescription: string;
    identityId: string;
  }): Promise<boolean> {
    const html = this.getIdentityCreatedTemplate(params);

    return this.sendEmail({
      to: params.to,
      subject: `✨ Your Identity "${params.identityName}" Has Been Created!`,
      html,
      text: `Congratulations! Your identity "${params.identityName}" has been successfully created on Eyekon.`,
    });
  }

  /**
   * Send credential issued email
   */
  async sendCredentialIssuedEmail(params: {
    to: string;
    userName: string;
    credentialType: string;
    issuerName: string;
    credentialId: string;
  }): Promise<boolean> {
    const html = this.getCredentialIssuedTemplate(params);

    return this.sendEmail({
      to: params.to,
      subject: `🎓 New Credential Issued: ${params.credentialType}`,
      html,
      text: `You've received a new credential "${params.credentialType}" from ${params.issuerName}.`,
    });
  }

  /**
   * Send timeline created confirmation email
   */
  async sendTimelineCreatedEmail(params: {
    to: string;
    userName: string;
    timelineName: string;
    timelineDescription: string;
    timelineId: string;
    totalChapters: number;
  }): Promise<boolean> {
    const html = this.getTimelineCreatedTemplate(params);

    return this.sendEmail({
      to: params.to,
      subject: `📚 Your Timeline "${params.timelineName}" Has Been Created!`,
      html,
      text: `Congratulations! Your timeline "${params.timelineName}" has been successfully created on Eyekon.`,
    });
  }

  /**
   * Send chapter added to timeline email
   */
  async sendChapterAddedEmail(params: {
    to: string;
    userName: string;
    timelineName: string;
    timelineId: string;
    chapterName: string;
    chapterNumber: number;
    chapterImage?: string;
  }): Promise<boolean> {
    const html = this.getChapterAddedTemplate(params);

    return this.sendEmail({
      to: params.to,
      subject: `📖 Chapter ${params.chapterNumber} Added to "${params.timelineName}"`,
      html,
      text: `Chapter ${params.chapterNumber} "${params.chapterName}" has been added to your timeline "${params.timelineName}".`,
    });
  }

  /**
   * Send timeline published/on blockchain email
   */
  async sendTimelinePublishedEmail(params: {
    to: string;
    userName: string;
    timelineName: string;
    timelineId: string;
    blockchainTimelineId?: string;
  }): Promise<boolean> {
    const html = this.getTimelinePublishedTemplate(params);

    return this.sendEmail({
      to: params.to,
      subject: `🚀 Your Timeline "${params.timelineName}" is Now on Blockchain!`,
      html,
      text: `Your timeline "${params.timelineName}" has been published on the blockchain and is now available for users to explore.`,
    });
  }

  /**
   * Identity claimed email template
   */
  private getIdentityClaimedTemplate(params: {
    userName: string;
    identityName: string;
    identityImage: string;
    identityDescription: string;
    organizationName: string;
    transactionHash: string;
  }): string {
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Identity Claimed</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 40px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">🎉 Congratulations!</h1>
              <p style="margin: 10px 0 0 0; color: #ffffff; font-size: 16px; opacity: 0.95;">You've Successfully Claimed Your Identity</p>
            </td>
          </tr>
          
          <!-- Identity Image -->
          <tr>
            <td style="padding: 30px; text-align: center;">
              <img src="${params.identityImage}" alt="${params.identityName}" style="max-width: 300px; width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
            </td>
          </tr>
          
          <!-- Content -->
          <tr>
            <td style="padding: 0 40px 30px 40px;">
              <h2 style="margin: 0 0 15px 0; color: #1a202c; font-size: 24px; font-weight: 600;">${params.identityName}</h2>
              <p style="margin: 0 0 20px 0; color: #4a5568; font-size: 16px; line-height: 1.6;">${params.identityDescription}</p>
              
              <div style="background-color: #f7fafc; border-left: 4px solid #667eea; padding: 20px; margin: 25px 0; border-radius: 4px;">
                <p style="margin: 0 0 10px 0; color: #2d3748; font-size: 14px;"><strong>Organization:</strong> ${params.organizationName}</p>
                <p style="margin: 0; color: #2d3748; font-size: 14px;"><strong>Transaction:</strong> <span style="font-family: monospace; font-size: 12px; word-break: break-all;">${params.transactionHash}</span></p>
              </div>
              
              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                Your identity NFT has been successfully minted and transferred to your wallet. You can now view it in your collection and showcase it across the Eyekon platform.
              </p>
            </td>
          </tr>
          
          <!-- CTA Button -->
          <tr>
            <td style="padding: 0 40px 40px 40px; text-align: center;">
              <a href="${this.frontendUrl}/my-collection" style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);">
                View My Collection
              </a>
            </td>
          </tr>
          
          <!-- Footer -->
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Thank you for being part of the Eyekon community!</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">
                <a href="${this.frontendUrl}" style="color: #667eea; text-decoration: none;">Visit Eyekon</a> | 
                <a href="${this.frontendUrl}/support" style="color: #667eea; text-decoration: none;">Support</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }

  /**
   * Identity invitation email template
   */
  private getIdentityInvitationTemplate(params: {
    recipientName?: string;
    identityName: string;
    identityImage: string;
    identityDescription: string;
    organizationName: string;
    invitationToken: string;
    expiresAt?: Date;
  }): string {
    const invitationUrl = `${this.frontendUrl}/invite/${params.invitationToken}`;
    const expiryText = params.expiresAt 
      ? `This invitation expires on ${params.expiresAt.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}.`
      : 'This invitation does not expire.';

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Exclusive Identity Invitation</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); padding: 40px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">🎁 Exclusive Invitation</h1>
              <p style="margin: 10px 0 0 0; color: #ffffff; font-size: 16px; opacity: 0.95;">You've Been Invited to Claim a Special Identity</p>
            </td>
          </tr>
          
          <!-- Greeting -->
          <tr>
            <td style="padding: 30px 40px 20px 40px;">
              <p style="margin: 0; color: #2d3748; font-size: 16px;">
                ${params.recipientName ? `Hi ${params.recipientName},` : 'Hello,'}
              </p>
            </td>
          </tr>
          
          <!-- Identity Image -->
          <tr>
            <td style="padding: 20px 30px; text-align: center;">
              <img src="${params.identityImage}" alt="${params.identityName}" style="max-width: 300px; width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
            </td>
          </tr>
          
          <!-- Content -->
          <tr>
            <td style="padding: 0 40px 30px 40px;">
              <h2 style="margin: 0 0 15px 0; color: #1a202c; font-size: 24px; font-weight: 600;">${params.identityName}</h2>
              <p style="margin: 0 0 20px 0; color: #4a5568; font-size: 16px; line-height: 1.6;">${params.identityDescription}</p>
              
              <div style="background-color: #fff5f5; border-left: 4px solid #f5576c; padding: 20px; margin: 25px 0; border-radius: 4px;">
                <p style="margin: 0 0 10px 0; color: #2d3748; font-size: 14px;"><strong>From:</strong> ${params.organizationName}</p>
                <p style="margin: 0; color: #2d3748; font-size: 14px;"><strong>Status:</strong> Invite-Only</p>
              </div>
              
              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                You've been specially selected to claim this exclusive identity. This is a limited invitation that grants you access to claim this unique NFT identity.
              </p>
              
              <p style="margin: 15px 0; color: #718096; font-size: 14px; font-style: italic;">
                ${expiryText}
              </p>
            </td>
          </tr>
          
          <!-- CTA Button -->
          <tr>
            <td style="padding: 0 40px 40px 40px; text-align: center;">
              <a href="${invitationUrl}" style="display: inline-block; background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(245, 87, 108, 0.4);">
                Claim Your Identity
              </a>
              <p style="margin: 20px 0 0 0; color: #a0aec0; font-size: 12px;">
                Or copy this link: <br>
                <span style="font-family: monospace; font-size: 11px; word-break: break-all; color: #718096;">${invitationUrl}</span>
              </p>
            </td>
          </tr>
          
          <!-- Footer -->
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Welcome to the Eyekon community!</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">
                <a href="${this.frontendUrl}" style="color: #f5576c; text-decoration: none;">Visit Eyekon</a> | 
                <a href="${this.frontendUrl}/support" style="color: #f5576c; text-decoration: none;">Support</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }

  /**
   * Guest purchase confirmation email template
   */
  private getGuestPurchaseTemplate(params: {
    identityName: string;
    identityImage: string;
    organizationName: string;
    walletAddress: string;
    transactionHash: string;
  }): string {
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Purchase Confirmed</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); padding: 40px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">✅ Purchase Confirmed!</h1>
              <p style="margin: 10px 0 0 0; color: #ffffff; font-size: 16px; opacity: 0.95;">Your Identity NFT is Ready</p>
            </td>
          </tr>
          
          <!-- Identity Image -->
          <tr>
            <td style="padding: 30px; text-align: center;">
              <img src="${params.identityImage}" alt="${params.identityName}" style="max-width: 300px; width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
            </td>
          </tr>
          
          <!-- Content -->
          <tr>
            <td style="padding: 0 40px 30px 40px;">
              <h2 style="margin: 0 0 15px 0; color: #1a202c; font-size: 24px; font-weight: 600;">${params.identityName}</h2>
              
              <div style="background-color: #f0f9ff; border-left: 4px solid #4facfe; padding: 20px; margin: 25px 0; border-radius: 4px;">
                <p style="margin: 0 0 10px 0; color: #2d3748; font-size: 14px;"><strong>Organization:</strong> ${params.organizationName}</p>
                <p style="margin: 0 0 10px 0; color: #2d3748; font-size: 14px;"><strong>Wallet:</strong> <span style="font-family: monospace; font-size: 12px;">${params.walletAddress.substring(0, 10)}...${params.walletAddress.substring(params.walletAddress.length - 8)}</span></p>
                <p style="margin: 0; color: #2d3748; font-size: 14px;"><strong>Transaction:</strong> <span style="font-family: monospace; font-size: 12px; word-break: break-all;">${params.transactionHash}</span></p>
              </div>
              
              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                Great news! Your purchase has been confirmed and the identity NFT has been transferred to your wallet. 
              </p>
              
              <div style="background-color: #fffbeb; border: 1px solid #fbbf24; padding: 20px; margin: 25px 0; border-radius: 8px;">
                <p style="margin: 0 0 10px 0; color: #92400e; font-size: 15px; font-weight: 600;">📝 Next Steps:</p>
                <p style="margin: 0; color: #78350f; font-size: 14px; line-height: 1.6;">
                  Sign up or log in to Eyekon with the wallet address you used for this purchase. Once connected, your identity will automatically appear in your collection!
                </p>
              </div>
            </td>
          </tr>
          
          <!-- CTA Buttons -->
          <tr>
            <td style="padding: 0 40px 40px 40px; text-align: center;">
              <a href="${this.frontendUrl}/signup" style="display: inline-block; background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(79, 172, 254, 0.4); margin: 0 10px 10px 10px;">
                Sign Up Now
              </a>
              <a href="${this.frontendUrl}/login" style="display: inline-block; background-color: #ffffff; color: #4facfe; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; border: 2px solid #4facfe; margin: 0 10px 10px 10px;">
                Log In
              </a>
            </td>
          </tr>
          
          <!-- Footer -->
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Thank you for your purchase!</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">
                <a href="${this.frontendUrl}" style="color: #4facfe; text-decoration: none;">Visit Eyekon</a> | 
                <a href="${this.frontendUrl}/support" style="color: #4facfe; text-decoration: none;">Support</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }

  /**
   * Welcome email template for new users
   */
  private getWelcomeEmailTemplate(params: {
    userName: string;
  }): string {
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to Eyekon</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 50px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 32px; font-weight: 700;">🎉 Welcome to Eyekon!</h1>
              <p style="margin: 15px 0 0 0; color: #ffffff; font-size: 18px; opacity: 0.95;">Your Digital Identity Journey Begins</p>
            </td>
          </tr>

          <!-- Greeting -->
          <tr>
            <td style="padding: 40px 40px 20px 40px;">
              <h2 style="margin: 0 0 15px 0; color: #1a202c; font-size: 24px; font-weight: 600;">Hi ${params.userName}! 👋</h2>
              <p style="margin: 0 0 20px 0; color: #4a5568; font-size: 16px; line-height: 1.6;">
                We're thrilled to have you join the Eyekon community! You're now part of a revolutionary platform for blockchain-based digital identities and verifiable credentials.
              </p>
            </td>
          </tr>

          <!-- Features -->
          <tr>
            <td style="padding: 0 40px 30px 40px;">
              <h3 style="margin: 0 0 20px 0; color: #2d3748; font-size: 20px; font-weight: 600;">What You Can Do:</h3>

              <div style="margin-bottom: 20px;">
                <div style="display: inline-block; width: 40px; height: 40px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 50%; text-align: center; line-height: 40px; font-size: 20px; margin-right: 15px; vertical-align: middle;">🆔</div>
                <div style="display: inline-block; vertical-align: middle; width: calc(100% - 60px);">
                  <strong style="color: #2d3748; font-size: 16px;">Claim Digital Identities</strong>
                  <p style="margin: 5px 0 0 0; color: #718096; font-size: 14px;">Discover and claim unique NFT identities from verified organizations</p>
                </div>
              </div>

              <div style="margin-bottom: 20px;">
                <div style="display: inline-block; width: 40px; height: 40px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 50%; text-align: center; line-height: 40px; font-size: 20px; margin-right: 15px; vertical-align: middle;">🎓</div>
                <div style="display: inline-block; vertical-align: middle; width: calc(100% - 60px);">
                  <strong style="color: #2d3748; font-size: 16px;">Earn Credentials</strong>
                  <p style="margin: 5px 0 0 0; color: #718096; font-size: 14px;">Receive verifiable credentials that prove your achievements and skills</p>
                </div>
              </div>

              <div style="margin-bottom: 20px;">
                <div style="display: inline-block; width: 40px; height: 40px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 50%; text-align: center; line-height: 40px; font-size: 20px; margin-right: 15px; vertical-align: middle;">🏢</div>
                <div style="display: inline-block; vertical-align: middle; width: calc(100% - 60px);">
                  <strong style="color: #2d3748; font-size: 16px;">Create Organizations</strong>
                  <p style="margin: 5px 0 0 0; color: #718096; font-size: 14px;">Build your own organization and issue identities to your community</p>
                </div>
              </div>

              <div style="margin-bottom: 20px;">
                <div style="display: inline-block; width: 40px; height: 40px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 50%; text-align: center; line-height: 40px; font-size: 20px; margin-right: 15px; vertical-align: middle;">🔗</div>
                <div style="display: inline-block; vertical-align: middle; width: calc(100% - 60px);">
                  <strong style="color: #2d3748; font-size: 16px;">Connect Your Wallet</strong>
                  <p style="margin: 5px 0 0 0; color: #718096; font-size: 14px;">Link your Web3 wallet to manage your blockchain assets</p>
                </div>
              </div>
            </td>
          </tr>

          <!-- CTA Buttons -->
          <tr>
            <td style="padding: 0 40px 40px 40px; text-align: center;">
              <a href="${this.frontendUrl}/explore" style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4); margin: 0 10px 10px 10px;">
                Explore Identities
              </a>
              <a href="${this.frontendUrl}/dashboard" style="display: inline-block; background-color: #ffffff; color: #667eea; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; border: 2px solid #667eea; margin: 0 10px 10px 10px;">
                Go to Dashboard
              </a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Need help getting started?</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">
                <a href="${this.frontendUrl}/support" style="color: #667eea; text-decoration: none;">Visit Support Center</a> |
                <a href="${this.frontendUrl}/docs" style="color: #667eea; text-decoration: none;">Read Documentation</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }

  /**
   * Identity created email template
   */
  private getIdentityCreatedTemplate(params: {
    userName: string;
    identityName: string;
    identityImage: string;
    identityDescription: string;
    identityId: string;
  }): string {
    const identityUrl = `${this.frontendUrl}/identity/${params.identityId}`;

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Identity Created</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); padding: 40px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">✨ Identity Created!</h1>
              <p style="margin: 10px 0 0 0; color: #ffffff; font-size: 16px; opacity: 0.95;">Your New Identity is Ready</p>
            </td>
          </tr>

          <!-- Identity Image -->
          <tr>
            <td style="padding: 30px; text-align: center;">
              <img src="${params.identityImage}" alt="${params.identityName}" style="max-width: 300px; width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 0 40px 30px 40px;">
              <h2 style="margin: 0 0 15px 0; color: #1a202c; font-size: 24px; font-weight: 600;">${params.identityName}</h2>
              <p style="margin: 0 0 20px 0; color: #4a5568; font-size: 16px; line-height: 1.6;">${params.identityDescription}</p>

              <div style="background-color: #fff5f5; border-left: 4px solid #f5576c; padding: 20px; margin: 25px 0; border-radius: 4px;">
                <p style="margin: 0 0 10px 0; color: #2d3748; font-size: 14px;"><strong>Status:</strong> Pending Blockchain Registration</p>
                <p style="margin: 0; color: #718096; font-size: 13px;">Your identity will be registered on the blockchain shortly. You'll receive another email once it's ready to be claimed!</p>
              </div>

              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                Congratulations, ${params.userName}! Your identity has been successfully created. Once it's registered on the blockchain, users will be able to discover and claim it.
              </p>
            </td>
          </tr>

          <!-- CTA Button -->
          <tr>
            <td style="padding: 0 40px 40px 40px; text-align: center;">
              <a href="${identityUrl}" style="display: inline-block; background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(245, 87, 108, 0.4);">
                View Identity
              </a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Thank you for creating with Eyekon!</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">
                <a href="${this.frontendUrl}/my-creations" style="color: #f5576c; text-decoration: none;">My Creations</a> |
                <a href="${this.frontendUrl}/support" style="color: #f5576c; text-decoration: none;">Support</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }

  /**
   * Credential issued email template
   */
  private getCredentialIssuedTemplate(params: {
    userName: string;
    credentialType: string;
    issuerName: string;
    credentialId: string;
  }): string {
    const credentialUrl = `${this.frontendUrl}/credentials/${params.credentialId}`;

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Credential Issued</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); padding: 40px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">🎓 New Credential Issued!</h1>
              <p style="margin: 10px 0 0 0; color: #ffffff; font-size: 16px; opacity: 0.95;">You've Received a Verifiable Credential</p>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 40px 40px 30px 40px;">
              <p style="margin: 0 0 20px 0; color: #2d3748; font-size: 16px;">Hi ${params.userName},</p>

              <h2 style="margin: 0 0 15px 0; color: #1a202c; font-size: 24px; font-weight: 600;">${params.credentialType}</h2>

              <div style="background-color: #f0f9ff; border-left: 4px solid #4facfe; padding: 20px; margin: 25px 0; border-radius: 4px;">
                <p style="margin: 0 0 10px 0; color: #2d3748; font-size: 14px;"><strong>Issued By:</strong> ${params.issuerName}</p>
                <p style="margin: 0; color: #2d3748; font-size: 14px;"><strong>Status:</strong> Active & Verified</p>
              </div>

              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                Congratulations! You've been issued a new verifiable credential. This credential is stored on the blockchain and can be used to prove your achievements, skills, or affiliations.
              </p>

              <p style="margin: 15px 0; color: #718096; font-size: 14px; line-height: 1.6;">
                You can view, share, and manage this credential from your dashboard. The credential is cryptographically signed and tamper-proof.
              </p>
            </td>
          </tr>

          <!-- CTA Button -->
          <tr>
            <td style="padding: 0 40px 40px 40px; text-align: center;">
              <a href="${credentialUrl}" style="display: inline-block; background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(79, 172, 254, 0.4);">
                View Credential
              </a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Keep building your digital reputation!</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">
                <a href="${this.frontendUrl}/credentials" style="color: #4facfe; text-decoration: none;">My Credentials</a> |
                <a href="${this.frontendUrl}/support" style="color: #4facfe; text-decoration: none;">Support</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }

  /**
   * Timeline created email template
   */
  private getTimelineCreatedTemplate(params: {
    userName: string;
    timelineName: string;
    timelineDescription: string;
    timelineId: string;
    totalChapters: number;
  }): string {
    const timelineUrl = `${this.frontendUrl}/timeline/${params.timelineId}`;
    const dashboardUrl = `${this.frontendUrl}/dashboard/timelines`;

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Timeline Created</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); padding: 40px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">📚 Timeline Created!</h1>
              <p style="margin: 10px 0 0 0; color: #ffffff; font-size: 16px; opacity: 0.95;">Your New Timeline is Ready</p>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 40px 40px 30px 40px;">
              <p style="margin: 0 0 20px 0; color: #2d3748; font-size: 16px;">Hi ${params.userName},</p>

              <h2 style="margin: 0 0 15px 0; color: #1a202c; font-size: 24px; font-weight: 600;">${params.timelineName}</h2>
              <p style="margin: 0 0 20px 0; color: #4a5568; font-size: 16px; line-height: 1.6;">${params.timelineDescription}</p>

              <div style="background-color: #fffbeb; border-left: 4px solid #f59e0b; padding: 20px; margin: 25px 0; border-radius: 4px;">
                <p style="margin: 0 0 10px 0; color: #92400e; font-size: 14px;"><strong>Planned Chapters:</strong> ${params.totalChapters}</p>
                <p style="margin: 0; color: #78350f; font-size: 13px;">Start adding chapters to build your evolution timeline!</p>
              </div>

              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                Your timeline has been successfully created. Now you can start adding chapters (evolution identities) to create a compelling journey for your audience.
              </p>

              <div style="background-color: #f7fafc; padding: 20px; border-radius: 8px; margin: 25px 0;">
                <p style="margin: 0 0 15px 0; color: #2d3748; font-size: 14px; font-weight: 600;">Next Steps:</p>
                <ul style="margin: 0; padding-left: 20px; color: #4a5568; font-size: 14px; line-height: 1.8;">
                  <li>Add your first chapter (evolution identity)</li>
                  <li>Configure chapter pricing and supply</li>
                  <li>Add exclusive content for chapter holders</li>
                  <li>Publish your timeline on the blockchain</li>
                </ul>
              </div>
            </td>
          </tr>

          <!-- CTA Buttons -->
          <tr>
            <td style="padding: 0 40px 40px 40px; text-align: center;">
              <a href="${timelineUrl}" style="display: inline-block; background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(245, 158, 11, 0.4); margin: 0 10px 10px 10px;">
                View Timeline
              </a>
              <a href="${dashboardUrl}" style="display: inline-block; background-color: #ffffff; color: #f59e0b; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; border: 2px solid #f59e0b; margin: 0 10px 10px 10px;">
                Manage Timelines
              </a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Thank you for creating with Eyekon!</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">
                <a href="${this.frontendUrl}/dashboard" style="color: #f59e0b; text-decoration: none;">Dashboard</a> |
                <a href="${this.frontendUrl}/support" style="color: #f59e0b; text-decoration: none;">Support</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }

  /**
   * Chapter added email template
   */
  private getChapterAddedTemplate(params: {
    userName: string;
    timelineName: string;
    timelineId: string;
    chapterName: string;
    chapterNumber: number;
    chapterImage?: string;
  }): string {
    const timelineUrl = `${this.frontendUrl}/timeline/${params.timelineId}`;

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Chapter Added</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 40px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">📖 Chapter Added!</h1>
              <p style="margin: 10px 0 0 0; color: #ffffff; font-size: 16px; opacity: 0.95;">Your Timeline is Growing</p>
            </td>
          </tr>

          ${params.chapterImage ? `
          <!-- Chapter Image -->
          <tr>
            <td style="padding: 30px; text-align: center;">
              <img src="${params.chapterImage}" alt="${params.chapterName}" style="max-width: 300px; width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
            </td>
          </tr>
          ` : ''}

          <!-- Content -->
          <tr>
            <td style="padding: ${params.chapterImage ? '0' : '40px'} 40px 30px 40px;">
              <p style="margin: 0 0 20px 0; color: #2d3748; font-size: 16px;">Hi ${params.userName},</p>

              <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 20px; margin: 0 0 25px 0; border-radius: 4px;">
                <p style="margin: 0 0 10px 0; color: #065f46; font-size: 16px; font-weight: 600;">Chapter ${params.chapterNumber}: ${params.chapterName}</p>
                <p style="margin: 0; color: #047857; font-size: 14px;">Added to: ${params.timelineName}</p>
              </div>

              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                Great progress! A new chapter has been added to your timeline. Your audience can now discover and claim this new evolution in your story.
              </p>

              <p style="margin: 15px 0; color: #718096; font-size: 14px; line-height: 1.6;">
                Don't forget to add exclusive content for chapter holders to increase engagement!
              </p>
            </td>
          </tr>

          <!-- CTA Button -->
          <tr>
            <td style="padding: 0 40px 40px 40px; text-align: center;">
              <a href="${timelineUrl}" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.4);">
                View Timeline
              </a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Keep building your evolution story!</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">
                <a href="${this.frontendUrl}/dashboard/timelines" style="color: #10b981; text-decoration: none;">Manage Timelines</a> |
                <a href="${this.frontendUrl}/support" style="color: #10b981; text-decoration: none;">Support</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }

  /**
   * Timeline published/on blockchain email template
   */
  private getTimelinePublishedTemplate(params: {
    userName: string;
    timelineName: string;
    timelineId: string;
    blockchainTimelineId?: string;
  }): string {
    const timelineUrl = `${this.frontendUrl}/timeline/${params.timelineId}`;

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Timeline Published</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%); padding: 40px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">🚀 Timeline Published!</h1>
              <p style="margin: 10px 0 0 0; color: #ffffff; font-size: 16px; opacity: 0.95;">Your Timeline is Now on Blockchain</p>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 40px 40px 30px 40px;">
              <p style="margin: 0 0 20px 0; color: #2d3748; font-size: 16px;">Hi ${params.userName},</p>

              <h2 style="margin: 0 0 15px 0; color: #1a202c; font-size: 24px; font-weight: 600;">${params.timelineName}</h2>

              <div style="background-color: #f5f3ff; border-left: 4px solid #8b5cf6; padding: 20px; margin: 25px 0; border-radius: 4px;">
                <p style="margin: 0 0 10px 0; color: #5b21b6; font-size: 14px;"><strong>Status:</strong> ✅ Live on Blockchain</p>
                ${params.blockchainTimelineId ? `<p style="margin: 0; color: #5b21b6; font-size: 14px;"><strong>Blockchain ID:</strong> <span style="font-family: monospace; font-size: 12px;">${params.blockchainTimelineId}</span></p>` : ''}
              </div>

              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                Congratulations! Your timeline has been successfully published to the blockchain. It's now publicly discoverable and users can start claiming your evolution chapters.
              </p>

              <div style="background-color: #f7fafc; padding: 20px; border-radius: 8px; margin: 25px 0;">
                <p style="margin: 0 0 15px 0; color: #2d3748; font-size: 14px; font-weight: 600;">What's Next:</p>
                <ul style="margin: 0; padding-left: 20px; color: #4a5568; font-size: 14px; line-height: 1.8;">
                  <li>Share your timeline on social media</li>
                  <li>Engage with your early adopters</li>
                  <li>Monitor claims and holder analytics</li>
                  <li>Plan and add more chapters</li>
                </ul>
              </div>
            </td>
          </tr>

          <!-- CTA Button -->
          <tr>
            <td style="padding: 0 40px 40px 40px; text-align: center;">
              <a href="${timelineUrl}" style="display: inline-block; background: linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%); color: #ffffff; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 12px rgba(139, 92, 246, 0.4);">
                View Timeline
              </a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Your timeline is now live!</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">
                <a href="${this.frontendUrl}/dashboard/analytics" style="color: #8b5cf6; text-decoration: none;">Analytics</a> |
                <a href="${this.frontendUrl}/support" style="color: #8b5cf6; text-decoration: none;">Support</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }
}
