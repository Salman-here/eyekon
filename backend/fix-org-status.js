const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  
  // Update all pending organizations to not_registered
  const result = await Organization.updateMany(
    { blockchainSyncStatus: 'pending', blockchainOrgId: null },
    { $set: { blockchainSyncStatus: 'not_registered' } }
  );
  
  console.log(`Updated ${result.modifiedCount} organizations from 'pending' to 'not_registered'`);
  
  // Show updated organizations
  const orgs = await Organization.find().sort({ createdAt: -1 }).limit(5).lean();
  
  console.log('\nOrganizations:');
  orgs.forEach(org => {
    console.log(`- ${org.name}: ${org.blockchainSyncStatus}`);
  });
  
  await mongoose.disconnect();
  process.exit(0);
}).catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
