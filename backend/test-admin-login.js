/**
 * Test Admin Login via API
 */

const axios = require('axios');

async function testLogin() {
  try {
    console.log('🔐 Testing admin login...\n');

    const API_URL = process.env.API_URL || 'https://eyekon-8fb9efca4072.herokuapp.com/api';
    
    console.log(`API URL: ${API_URL}\n`);

    const loginData = {
      email: 'admin@eyekon.com',
      password: 'Admin@123456'
    };

    console.log('Login credentials:');
    console.log(`   Email: ${loginData.email}`);
    console.log(`   Password: ${loginData.password}\n`);

    console.log('Sending login request...\n');

    const response = await axios.post(`${API_URL}/auth/login`, loginData, {
      headers: {
        'Content-Type': 'application/json'
      },
      validateStatus: () => true // Don't throw on any status
    });

    console.log(`Response Status: ${response.status}\n`);

    if (response.status === 200 || response.status === 201) {
      console.log('✅ Login successful!\n');
      console.log('Response data:');
      console.log(JSON.stringify(response.data, null, 2));
      
      if (response.data.accessToken) {
        console.log('\n🎉 Access token received!');
        console.log(`Token: ${response.data.accessToken.substring(0, 50)}...`);
      }
    } else {
      console.log('❌ Login failed!\n');
      console.log('Error response:');
      console.log(JSON.stringify(response.data, null, 2));
    }

  } catch (error) {
    console.error('❌ Error during login test:', error.message);
    if (error.response) {
      console.error('Response status:', error.response.status);
      console.error('Response data:', error.response.data);
    }
  }
}

// Run the test
testLogin()
  .then(() => {
    console.log('\n✅ Test completed!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Test failed:', error);
    process.exit(1);
  });
