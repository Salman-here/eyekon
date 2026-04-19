const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const CredentialType = mongoose.model('CredentialType', new mongoose.Schema({}, { strict: false, collection: 'credentialtypes' }));
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  
  console.log('=== Checking Credential Types ===\n');
  
  const types = await CredentialType.find({}).lean();
  console.log(`Total credential types: ${types.length}\n`);
  
  for (const type of types) {
    console.log(`--- ${type.name} ---`);
    console.log('ID:', type._id);
    console.log('Organization ID:', type.organizationId);
    console.log('Description:', type.description);
    console.log('Transferable:', type.transferable);
    console.log('Expiry Type:', type.expiryType);
    console.log('Expiry Duration:', type.expiryDuration);
    console.log('Attributes:', JSON.stringify(type.attributes, null, 2));
    console.log('Total Issued:', type.totalIssued);
    console.log('Active Count:', type.activeCount);
    console.log('Created At:', type.createdAt);
    
    // Get organization info
    if (type.organizationId) {
      const org = await Organization.findById(type.organizationId).lean();
      if (org) {
        console.log('Organization:', org.name);
        console.log('KYB Status:', org.kybStatus);
      }
    }
    console.log('');
  }
  
  await mongoose.disconnect();
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
