const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const IdentityOwnership = mongoose.model('IdentityOwnership', new mongoose.Schema({}, { strict: false, collection: 'identityownerships' }));
  
  console.log('=== Fixing Identity Ownership User IDs ===\n');
  
  // Get all ownerships
  const ownerships = await IdentityOwnership.find({}).lean();
  console.log(`Total ownerships found: ${ownerships.length}\n`);
  
  let fixed = 0;
  let notFound = 0;
  
  for (const ownership of ownerships) {
    if (!ownership.ownerAddress) {
      console.log(`Skipping ownership ${ownership._id} - no ownerAddress`);
      continue;
    }
    
    // Find user by wallet address
    const user = await User.findOne({
      'walletAddresses.address': { $regex: new RegExp(`^${ownership.ownerAddress}$`, 'i') }
    }).lean();
    
    if (user) {
      // Update the ownership record
      await IdentityOwnership.updateOne(
        { _id: ownership._id },
        { $set: { ownerUserId: user._id } }
      );
      console.log(`✓ Fixed ownership ${ownership._id} - linked to user ${user.email} (${user._id})`);
      fixed++;
    } else {
      console.log(`✗ No user found for wallet ${ownership.ownerAddress} (ownership ${ownership._id})`);
      notFound++;
    }
  }
  
  console.log(`\n=== Summary ===`);
  console.log(`Fixed: ${fixed}`);
  console.log(`Not found: ${notFound}`);
  console.log(`Total: ${ownerships.length}`);
  
  await mongoose.disconnect();
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
