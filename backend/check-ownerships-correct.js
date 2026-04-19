const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const IdentityOwnership = mongoose.model('IdentityOwnership', new mongoose.Schema({}, { strict: false, collection: 'identityownerships' }));
  const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false, collection: 'identities' }));
  
  const salUser = await User.findOne({ email: 'sal@gmail.com' });
  console.log('Sal user ID:', salUser._id.toString());
  console.log('Sal wallet:', salUser.primaryWalletAddress.toLowerCase());
  
  console.log('\n=== All Identity Ownerships ===');
  const ownerships = await IdentityOwnership.find({}).sort({ createdAt: -1 }).lean();
  console.log('Total ownerships found:', ownerships.length);
  
  for (const ownership of ownerships) {
    const identity = await Identity.findById(ownership.identityId).lean();
    console.log('\n---');
    console.log('Identity:', identity ? identity.name : 'Unknown');
    console.log('Identity ID:', ownership.identityId);
    console.log('Owner User ID:', ownership.ownerUserId);
    console.log('Owner Address:', ownership.ownerAddress);
    console.log('Token ID:', ownership.tokenId);
    console.log('Transaction Hash:', ownership.transactionHash);
    console.log('Created At:', ownership.createdAt);
  }
  
  console.log('\n=== Checking for Sal\'s wallet address ===');
  const salWalletOwnerships = await IdentityOwnership.find({ 
    ownerAddress: { $regex: new RegExp(salUser.primaryWalletAddress, 'i') }
  }).lean();
  console.log('Ownerships by wallet address:', salWalletOwnerships.length);
  
  console.log('\n=== Checking for Sal\'s user ID ===');
  const salUserOwnerships = await IdentityOwnership.find({ 
    ownerUserId: salUser._id
  }).lean();
  console.log('Ownerships by user ID:', salUserOwnerships.length);
  
  await mongoose.disconnect();
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
