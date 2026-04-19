const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false, collection: 'identities' }));
  
  const user = await User.findOne({ email: 'sal@gmail.com' });
  console.log('User found:', JSON.stringify(user, null, 2));
  
  if (user) {
    console.log('\n=== Identities created by this user ===');
    const createdIdentities = await Identity.find({ createdBy: user._id }).lean();
    console.log('Created identities count:', createdIdentities.length);
    createdIdentities.forEach(id => {
      console.log(`- ${id.name} (${id._id}), owner: ${id.owner}, claimedBy: ${id.claimedBy}, status: ${id.status}`);
    });
    
    console.log('\n=== Identities owned/claimed by this user ===');
    const ownedIdentities = await Identity.find({ 
      $or: [
        { owner: user._id },
        { claimedBy: user._id }
      ]
    }).lean();
    console.log('Owned/claimed identities count:', ownedIdentities.length);
    ownedIdentities.forEach(id => {
      console.log(`- ${id.name} (${id._id}), createdBy: ${id.createdBy}, owner: ${id.owner}, claimedBy: ${id.claimedBy}, status: ${id.status}`);
    });
  }
  
  await mongoose.disconnect();
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
