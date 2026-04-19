require('dotenv').config();
const brevo = require('@getbrevo/brevo');

async function checkBrevoAccount() {
  const apiKey = process.env.BREVO_API_KEY;
  
  console.log('Checking Brevo account...\n');
  
  try {
    // Check account info
    const accountApi = new brevo.AccountApi();
    accountApi.setApiKey(brevo.AccountApiApiKeys.apiKey, apiKey);
    
    const account = await accountApi.getAccount();
    console.log('✅ Brevo Account Info:');
    console.log('Email:', account.response.body.email);
    console.log('Company:', account.response.body.companyName || 'Not set');
    console.log('Plan:', account.response.body.plan?.[0]?.type || 'Free');
    console.log('');
    
    // Try to send a test email to see what error we get
    console.log('Testing email send...\n');
    const apiInstance = new brevo.TransactionalEmailsApi();
    apiInstance.setApiKey(brevo.TransactionalEmailsApiApiKeys.apiKey, apiKey);
    
    const sendSmtpEmail = new brevo.SendSmtpEmail();
    sendSmtpEmail.sender = { 
      name: 'Eyekon Platform', 
      email: account.response.body.email // Use account email
    };
    sendSmtpEmail.to = [{ email: 'xalman2007@gmail.com' }];
    sendSmtpEmail.subject = 'Test Email from Eyekon';
    sendSmtpEmail.htmlContent = '<html><body><h1>Test</h1><p>This is a test email.</p></body></html>';
    
    const result = await apiInstance.sendTransacEmail(sendSmtpEmail);
    console.log('✅ Test email sent successfully!');
    console.log('');
    console.log('📝 Use this email in your configuration:');
    console.log(`BREVO_FROM_EMAIL=${account.response.body.email}`);
    console.log('');
    console.log('Update .env and Heroku with:');
    console.log(`heroku config:set BREVO_FROM_EMAIL=${account.response.body.email} --app eyekon`);
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    if (error.response?.body) {
      console.error('Details:', JSON.stringify(error.response.body, null, 2));
    }
    
    console.log('\n📝 Possible solutions:');
    console.log('1. Verify a sender email at: https://app.brevo.com/settings/senders');
    console.log('2. Use your Brevo account email as the FROM address');
    console.log('3. Check Brevo dashboard for any account issues');
  }
}

checkBrevoAccount();
