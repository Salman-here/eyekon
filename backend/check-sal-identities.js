const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false, collection: 'identities' }));
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  
  const salUser = await User.findOne({ email: 'sal@gmail.com' });
  console.log('Sal user ID:', salUser._id.toString());
  console.log('Sal wallet:', salUser.primaryWalletAddress);
  
  console.log('\n=== Organizations owned by Sal ===');
  const salOrgs = await Organization.find({
    $or: [
      { owner: salUser._id },
      { 'members.userId': salUser._id }
    ]
  }).lean();
  console.log('Organizations count:', salOrgs.length);
  salOrgs.forEach(org => {
    console.log(`- ${org.name} (${org._id}), owner: ${org.owner}`);
  });
  
  console.log('\n=== Identities in Sal\'s organizations ===');
  const salOrgIds = salOrgs.map(org => org._id);
  const identitiesInSalOrgs = await Identity.find({
    organizationId: { $in: salOrgIds }
  }).lean();
  console.log('Identities count:', identitiesInSalOrgs.length);
  identitiesInSalOrgs.forEach(id => {
    console.log(`- ${id.name} (${id._id}), org: ${id.organizationId}`);
  });
  
  await mongoose.disconnect();
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
