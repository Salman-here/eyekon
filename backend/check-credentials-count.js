const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const Credential = mongoose.model('Credential', new mongoose.Schema({}, { strict: false, collection: 'credentials' }));
  const count = await Credential.countDocuments();
  console.log('Total credentials in database:', count);
  
  if (count > 0) {
    const sample = await Credential.findOne()
      .populate('credentialTypeId')
      .populate('recipientUserId')
      .populate('issuerOrganizationId');
    console.log('\nSample credential:');
    console.log('- Type:', sample.credentialTypeId?.name || 'N/A');
    console.log('- Recipient:', sample.recipientUserId?.email || 'N/A');
    console.log('- Issuer:', sample.issuerOrganizationId?.name || 'N/A');
    console.log('- Status:', sample.status);
    console.log('- Blockchain Status:', sample.blockchainSyncStatus);
  }
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
