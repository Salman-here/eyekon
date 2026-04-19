const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false, collection: 'identities' }));
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  
  const salUser = await User.findOne({ email: 'sal@gmail.com' });
  console.log('Sal user ID:', salUser._id.toString());
  console.log('Sal wallet:', salUser.primaryWalletAddress);
  
  console.log('\n=== All Identities ===');
  const identities = await Identity.find({}).sort({ createdAt: -1 }).limit(20).lean();
  console.log('Total identities found:', identities.length);
  
  for (const id of identities) {
    console.log(`\n--- ${id.name} (${id._id}) ---`);
    console.log('Status:', id.status);
    console.log('CreatedBy:', id.createdBy);
    console.log('Owner:', id.owner);
    console.log('ClaimedBy:', id.claimedBy);
    console.log('WalletAddress:', id.walletAddress);
    console.log('TokenId:', id.tokenId);
    console.log('IsMinted:', id.isMinted);
    console.log('CreatedAt:', id.createdAt);
  }
  
  await mongoose.disconnect();
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
