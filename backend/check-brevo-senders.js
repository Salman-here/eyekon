require('dotenv').config();
const brevo = require('@getbrevo/brevo');

async function checkBrevoSenders() {
  const apiKey = process.env.BREVO_API_KEY;
  
  console.log('Checking Brevo account configuration...\n');
  
  try {
    // Initialize API
    const sendersApi = new brevo.SendersApi();
    sendersApi.setApiKey(brevo.SendersApiApiKeys.apiKey, apiKey);
    
    // Get all senders
    console.log('Fetching verified sender emails...\n');
    const result = await sendersApi.getSenders();
    
    if (result.response.body.senders && result.response.body.senders.length > 0) {
      console.log('✅ Verified Sender Emails:\n');
      result.response.body.senders.forEach((sender, index) => {
        console.log(`${index + 1}. ${sender.name} <${sender.email}>`);
        console.log(`   Status: ${sender.active ? '✅ Active' : '❌ Inactive'}`);
        console.log('');
      });
      
      console.log('\n📝 Update your .env file with one of these emails:');
      const firstSender = result.response.body.senders[0];
      console.log(`BREVO_FROM_EMAIL=${firstSender.email}`);
      console.log(`BREVO_FROM_NAME=${firstSender.name}`);
      
      console.log('\n📝 Update Heroku:');
      console.log(`heroku config:set BREVO_FROM_EMAIL=${firstSender.email} BREVO_FROM_NAME="${firstSender.name}" --app eyekon`);
      
    } else {
      console.log('❌ No verified sender emails found!\n');
      console.log('You need to add and verify a sender email in Brevo:\n');
      console.log('1. Go to: https://app.brevo.com/settings/senders');
      console.log('2. Click "Add a new sender"');
      console.log('3. Enter your email address');
      console.log('4. Verify it (check your inbox for verification email)');
      console.log('5. Come back and run this script again');
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    if (error.response) {
      console.error('Response:', error.response.body);
    }
  }
}

checkBrevoSenders();
