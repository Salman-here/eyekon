const axios = require('axios');

const orgId = '697a2a40f753c9cfb0e9a9bf';
const userId = '6976d229969d061c04cf2307';

// First, let's check if we can get a token
async function testOrgAPI() {
  try {
    // Test without auth first
    console.log('Testing GET /api/organizations/' + orgId + ' without auth...');
    try {
      const response = await axios.get(`http://localhost:3000/api/organizations/${orgId}`);
      console.log('Success (no auth):', response.data);
    } catch (error) {
      console.log('Error (no auth):', error.response?.status, error.response?.data?.message);
    }
    
    // Now let's check what the actual error is
    console.log('\nChecking database directly...');
    const mongoose = require('mongoose');
    require('dotenv').config();
    
    await mongoose.connect(process.env.MONGODB_URI);
    
    const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
    const OrganizationMember = mongoose.model('OrganizationMember', new mongoose.Schema({}, { strict: false, collection: 'organizationmembers' }));
    
    const org = await Organization.findById(orgId).lean();
    console.log('Organization exists:', !!org);
    if (org) {
      console.log('  Name:', org.name);
      console.log('  Owner:', org.ownerUserId);
      console.log('  Status:', org.blockchainSyncStatus);
    }
    
    const members = await OrganizationMember.find({ organizationId: orgId }).lean();
    console.log('Members:', members.length);
    members.forEach(m => {
      console.log('  -', m.userId, '(', m.role, ')');
    });
    
    await mongoose.disconnect();
    
  } catch (error) {
    console.error('Error:', error.message);
  }
}

testOrgAPI();
