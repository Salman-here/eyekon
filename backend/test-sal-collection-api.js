const axios = require('axios');
require('dotenv').config();

const API_URL = process.env.API_URL || 'http://localhost:3001';

async function testCollection() {
  try {
    // First, login as sal@gmail.com
    console.log('=== Logging in as sal@gmail.com ===');
    const loginResponse = await axios.post(`${API_URL}/auth/login`, {
      email: 'sal@gmail.com',
      password: 'Test@1234'
    });
    
    const token = loginResponse.data.accessToken;
    console.log('✓ Logged in successfully');
    
    // Get user's organizations
    console.log('\n=== Fetching user organizations ===');
    const orgsResponse = await axios.get(`${API_URL}/organizations`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log('Organizations:', orgsResponse.data.organizations.length);
    orgsResponse.data.organizations.forEach(org => {
      console.log(`- ${org.name} (${org._id})`);
    });
    
    // Get all identities
    console.log('\n=== Fetching all identities ===');
    const identitiesResponse = await axios.get(`${API_URL}/identities`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log('Total identities:', identitiesResponse.data.length);
    
    // Get user profile
    console.log('\n=== Fetching user profile ===');
    const profileResponse = await axios.get(`${API_URL}/users/profile`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log('User wallet:', profileResponse.data.primaryWalletAddress);
    
  } catch (error) {
    console.error('Error:', error.response?.data || error.message);
  }
}

testCollection();
