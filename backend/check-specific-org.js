const mongoose = require('mongoose');
require('dotenv').config();

const orgId = process.argv[2] || '697a2924948b451387baac46';

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  const OrganizationMember = mongoose.model('OrganizationMember', new mongoose.Schema({}, { strict: false, collection: 'organizationmembers' }));
  
  const org = await Organization.findById(orgId).lean();
  
  if (org) {
    console.log('Organization found:');
    console.log('ID:', org._id);
    console.log('Name:', org.name);
    console.log('Description:', org.description);
    console.log('Owner:', org.ownerUserId);
    console.log('Wallet:', org.walletAddress);
    console.log('Status:', org.blockchainSyncStatus);
    console.log('Created:', org.createdAt);
    
    // Check members
    const members = await OrganizationMember.find({ organizationId: org._id }).lean();
    console.log('\nMembers:', members.length);
    members.forEach(m => {
      console.log('  -', m.userId, '(', m.role, ')');
    });
  } else {
    console.log('Organization NOT FOUND:', orgId);
  }
  
  await mongoose.disconnect();
  process.exit(0);
}).catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
