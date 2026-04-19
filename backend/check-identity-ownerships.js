const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const IdentityOwnership = mongoose.model('IdentityOwnership', new mongoose.Schema({}, { strict: false, collection: 'identityownerships' }));
  
  const salUser = await User.findOne({ email: 'sal@gmail.com' });
  console.log('Sal user ID:', salUser._id.toString());
  console.log('Sal wallet:', salUser.primaryWalletAddress);
  
  console.log('\n=== All Identity Ownerships ===');
  const ownerships = await IdentityOwnership.find({}).sort({ createdAt: -1 }).lean();
  console.log('Total ownerships found:', ownerships.length);
  
  for (const ownership of ownerships) {
    console.log('\n---');
    console.log('Identity ID:', ownership.identityId);
    console.log('User ID:', ownership.userId);
    console.log('Wallet Address:', ownership.walletAddress);
    console.log('Token ID:', ownership.tokenId);
    console.log('Quantity:', ownership.quantity);
    console.log('Created At:', ownership.createdAt);
  }
  
  console.log('\n=== Ownerships for Sal ===');
  const salOwnerships = await IdentityOwnership.find({ userId: salUser._id }).lean();
  console.log('Sal ownerships count:', salOwnerships.length);
  
  await mongoose.disconnect();
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
