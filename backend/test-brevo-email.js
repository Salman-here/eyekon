require('dotenv').config();
const brevo = require('@getbrevo/brevo');

async function testBrevoEmail() {
  const apiKey = process.env.BREVO_API_KEY;
  const fromEmail = process.env.BREVO_FROM_EMAIL || 'noreply@example.com';
  const fromName = process.env.BREVO_FROM_NAME || 'Eyekon Platform';
  
  console.log('Testing Brevo Email Service...\n');
  console.log('API Key:', apiKey ? `${apiKey.substring(0, 20)}...` : 'NOT SET');
  console.log('From Email:', fromEmail);
  console.log('From Name:', fromName);
  console.log('');
  
  if (!apiKey) {
    console.error('❌ BREVO_API_KEY is not set in .env file');
    return;
  }
  
  try {
    // Initialize Brevo API
    const apiInstance = new brevo.TransactionalEmailsApi();
    apiInstance.setApiKey(brevo.TransactionalEmailsApiApiKeys.apiKey, apiKey);
    
    // Create test email
    const sendSmtpEmail = new brevo.SendSmtpEmail();
    sendSmtpEmail.sender = { name: fromName, email: fromEmail };
    sendSmtpEmail.to = [{ email: 'test@example.com' }]; // Test email
    sendSmtpEmail.subject = 'Test Email from Eyekon';
    sendSmtpEmail.htmlContent = '<html><body><h1>Test Email</h1><p>This is a test email from Eyekon platform using Brevo.</p></body></html>';
    
    console.log('Sending test email...\n');
    
    const result = await apiInstance.sendTransacEmail(sendSmtpEmail);
    
    console.log('✅ Email sent successfully!');
    console.log('Message ID:', result.response.body.messageId);
    console.log('\n📧 Brevo is working! You can now send emails to any address.');
    console.log('\nNext steps:');
    console.log('1. Restart your backend server');
    console.log('2. Test sending an invitation email');
    console.log('3. Check recipient inbox');
    
  } catch (error) {
    console.error('❌ Failed to send email');
    console.error('Error:', error.message);
    if (error.response) {
      console.error('Response:', error.response.body);
    }
    console.log('\n📝 Troubleshooting:');
    console.log('1. Check if API key is valid');
    console.log('2. Verify Brevo account is active');
    console.log('3. Check Brevo dashboard: https://app.brevo.com/');
  }
}

testBrevoEmail();
