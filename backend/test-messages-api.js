/**
 * Test Messages API
 */

require('dotenv').config();
const axios = require('axios');

const API_URL = 'http://localhost:3000/api';

async function testMessagesAPI() {
  try {
    // First, login as sal@gmail.com to get a token
    console.log('1. Logging in as sal@gmail.com...');
    const loginResponse = await axios.post(`${API_URL}/auth/login`, {
      email: 'sal@gmail.com',
      password: 'password123', // You'll need to provide the actual password
    });

    const token = loginResponse.data.data.accessToken;
    console.log('✓ Login successful');
    console.log('Token:', token.substring(0, 20) + '...\n');

    // Get the organization ID
    const orgId = '697aaa131459539d85d70cb6'; // From the database check

    // Try to fetch messages
    console.log(`2. Fetching messages for organization ${orgId}...`);
    const messagesResponse = await axios.get(
      `${API_URL}/contact-messages/organization/${orgId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    console.log('✓ Messages fetched successfully');
    console.log('Response:', JSON.stringify(messagesResponse.data, null, 2));

  } catch (error) {
    console.error('✗ Error:', error.response?.data || error.message);
    console.error('Status:', error.response?.status);
  }
}

testMessagesAPI();
