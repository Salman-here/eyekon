require('dotenv').config();

async function testResendAPIKey() {
  const apiKey = process.env.RESEND_API_KEY;
  
  console.log('Testing Resend API Key...');
  console.log('API Key:', apiKey ? `${apiKey.substring(0, 10)}...` : 'NOT SET');
  
  if (!apiKey) {
    console.error('❌ RESEND_API_KEY is not set in .env file');
    return;
  }
  
  try {
    // Test the API key by trying to send a test email
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
        to: 'test@example.com', // This will fail but will validate the API key
        subject: 'Test Email',
        html: '<p>Test</p>',
      }),
    });
    
    const data = await response.json();
    
    if (response.status === 401) {
      console.error('❌ API Key is INVALID or EXPIRED');
      console.error('Response:', data);
      console.log('\n📝 To fix this:');
      console.log('1. Go to https://resend.com/api-keys');
      console.log('2. Create a new API key');
      console.log('3. Update RESEND_API_KEY in .env file');
      console.log('4. Update on Heroku: heroku config:set RESEND_API_KEY=your_new_key --app eyekon');
    } else if (response.status === 422) {
      console.log('✅ API Key is VALID');
      console.log('(Email validation failed as expected with test@example.com)');
      console.log('Response:', data);
    } else if (response.ok) {
      console.log('✅ API Key is VALID and email would be sent');
      console.log('Response:', data);
    } else {
      console.log('⚠️  Unexpected response status:', response.status);
      console.log('Response:', data);
    }
  } catch (error) {
    console.error('❌ Error testing API key:', error.message);
  }
}

testResendAPIKey();
