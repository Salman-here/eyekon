/**
 * Simple test script to verify Resend email configuration
 * 
 * Usage:
 *   node test-resend-email.js your-email@example.com
 */

require('dotenv').config();
const { Resend } = require('resend');

const recipientEmail = process.argv[2];

if (!recipientEmail) {
  console.error('❌ Please provide a recipient email address');
  console.log('Usage: node test-resend-email.js your-email@example.com');
  process.exit(1);
}

const apiKey = process.env.RESEND_API_KEY;
const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
const fromName = process.env.RESEND_FROM_NAME || 'Eyekon Platform';

if (!apiKey) {
  console.error('❌ RESEND_API_KEY not found in .env file');
  process.exit(1);
}

console.log('📧 Testing Resend Email Configuration...\n');
console.log('Configuration:');
console.log(`  API Key: ${apiKey.substring(0, 10)}...`);
console.log(`  From: ${fromName} <${fromEmail}>`);
console.log(`  To: ${recipientEmail}\n`);

const resend = new Resend(apiKey);

async function sendTestEmail() {
  try {
    console.log('📤 Sending test email...');
    
    const { data, error } = await resend.emails.send({
      from: `${fromName} <${fromEmail}>`,
      to: [recipientEmail],
      subject: '🎉 Test Email from Eyekon Platform',
      html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
          <tr>
            <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 40px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px;">✅ Email Test Successful!</h1>
              <p style="margin: 10px 0 0 0; color: #ffffff; font-size: 16px;">Your Resend configuration is working perfectly</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px 30px;">
              <h2 style="margin: 0 0 15px 0; color: #1a202c; font-size: 20px;">Configuration Details</h2>
              <div style="background-color: #f7fafc; border-left: 4px solid #667eea; padding: 20px; margin: 20px 0; border-radius: 4px;">
                <p style="margin: 0 0 10px 0; color: #2d3748; font-size: 14px;"><strong>From:</strong> ${fromName} &lt;${fromEmail}&gt;</p>
                <p style="margin: 0 0 10px 0; color: #2d3748; font-size: 14px;"><strong>To:</strong> ${recipientEmail}</p>
                <p style="margin: 0; color: #2d3748; font-size: 14px;"><strong>Status:</strong> ✅ Delivered</p>
              </div>
              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                Great news! Your email system is configured correctly and ready to send:
              </p>
              <ul style="color: #4a5568; font-size: 15px; line-height: 1.8;">
                <li>Identity claim confirmation emails</li>
                <li>Invite-only identity invitations</li>
                <li>Guest purchase confirmations</li>
              </ul>
              <p style="margin: 20px 0; color: #4a5568; font-size: 15px; line-height: 1.6;">
                You're using Resend's free testing domain <code style="background-color: #f7fafc; padding: 2px 6px; border-radius: 3px;">onboarding@resend.dev</code> which is perfect for development.
              </p>
              <div style="background-color: #fffbeb; border: 1px solid #fbbf24; padding: 15px; margin: 20px 0; border-radius: 8px;">
                <p style="margin: 0; color: #92400e; font-size: 14px;">
                  <strong>💡 Tip:</strong> When you get your own domain, update <code>RESEND_FROM_EMAIL</code> in your .env file to use your domain (e.g., noreply@yourdomain.com)
                </p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color: #f7fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 10px 0; color: #718096; font-size: 14px;">Eyekon Platform - Email System Test</p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">Powered by Resend</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
      `,
    });

    if (error) {
      console.error('❌ Failed to send email:', error);
      process.exit(1);
    }

    console.log('✅ Email sent successfully!');
    console.log(`   Email ID: ${data.id}`);
    console.log('\n📬 Check your inbox (and spam folder)!');
    console.log('\n💡 Tips:');
    console.log('   - Check spam folder if email doesn\'t appear');
    console.log('   - View email status at: https://resend.com/emails');
    console.log('   - Add onboarding@resend.dev to contacts to avoid spam');
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

sendTestEmail();
