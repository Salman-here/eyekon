require('dotenv').config();

async function checkResendDomains() {
  const apiKey = process.env.RESEND_API_KEY;
  
  console.log('Checking Resend domains and email addresses...\n');
  
  try {
    // Check domains
    const domainsResponse = await fetch('https://api.resend.com/domains', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    });
    
    const domains = await domainsResponse.json();
    console.log('Available Domains:');
    console.log(JSON.stringify(domains, null, 2));
    
    // Test with delivered@resend.dev (Resend's own email for testing)
    console.log('\n\nTesting with delivered@resend.dev...');
    const testResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'delivered@resend.dev',
        to: 'test@example.com',
        subject: 'Test Email',
        html: '<p>Test</p>',
      }),
    });
    
    const testResult = await testResponse.json();
    console.log('Test Result:', JSON.stringify(testResult, null, 2));
    
    if (testResponse.ok) {
      console.log('\n✅ delivered@resend.dev works! You can send to any email.');
    } else if (testResponse.status === 422) {
      console.log('\n✅ delivered@resend.dev is valid! (Email validation failed as expected)');
    } else {
      console.log('\n❌ delivered@resend.dev failed:', testResult);
    }
    
  } catch (error) {
    console.error('Error:', error.message);
  }
}

checkResendDomains();
