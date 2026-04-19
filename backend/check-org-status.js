const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  
  const orgs = await Organization.find().sort({ createdAt: -1 }).limit(3).lean();
  
  orgs.forEach(org => {
    console.log('---');
    console.log('ID:', org._id);
    console.log('Name:', org.name);
    console.log('Owner:', org.ownerUserId);
    console.log('Wallet:', org.walletAddress);
    console.log('Blockchain Status:', org.blockchainSyncStatus);
    console.log('Blockchain Org ID:', org.blockchainOrgId);
    console.log('Error:', org.blockchainSyncError);
    console.log('Created:', org.createdAt);
    console.log('Updated:', org.updatedAt);
  });
  
  await mongoose.disconnect();
  process.exit(0);
}).catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
