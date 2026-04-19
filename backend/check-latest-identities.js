const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false }), 'identities');
    const identities = await Identity.find().sort({ createdAt: -1 }).limit(5).lean();
    console.log('Latest 5 identities:');
    identities.forEach(id => {
      console.log(`- ID: ${id._id}, Name: ${id.name}, Org: ${id.organizationId}, Status: ${id.blockchainSyncStatus}, Created: ${id.createdAt}`);
    });
    process.exit(0);
  })
  .catch(err => {
    console.error('Error:', err.message);
    process.exit(1);
  });
