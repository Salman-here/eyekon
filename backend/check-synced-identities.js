const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false, collection: 'identities' }));
  
  const synced = await Identity.find({ blockchainSyncStatus: 'synced' }).limit(5);
  console.log('Synced identities:', synced.length);
  
  if (synced.length > 0) {
    console.log('\nTest with these identities:');
    synced.forEach(id => {
      console.log('- Name:', id.name);
      console.log('  ID:', id._id);
      console.log('  URL: http://localhost:8081/identity/' + id._id);
      console.log('  Price:', id.isFree ? 'Free' : (id.price / 1e18) + ' ETH');
      console.log('  Supply:', id.supply + '/' + (id.maxSupply || 'unlimited'));
      console.log('');
    });
  } else {
    console.log('\nNo synced identities found. Check all identities:');
    const all = await Identity.find({}).limit(5);
    all.forEach(id => {
      console.log('- Name:', id.name);
      console.log('  ID:', id._id);
      console.log('  Status:', id.blockchainSyncStatus);
      console.log('  URL: http://localhost:8081/identity/' + id._id);
      console.log('');
    });
  }
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
