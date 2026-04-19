const mongoose = require('mongoose');
require('dotenv').config();

async function check() {
  await mongoose.connect(process.env.MONGODB_URI);
  
  const userSchema = new mongoose.Schema({}, { strict: false, collection: 'users' });
  const User = mongoose.model('User', userSchema);
  
  const orgSchema = new mongoose.Schema({}, { strict: false, collection: 'organizations' });
  const Organization = mongoose.model('Organization', orgSchema);
  
  const identitySchema = new mongoose.Schema({}, { strict: false, collection: 'identities' });
  const Identity = mongoose.model('Identity', identitySchema);
  
  const wallet = '0x0a2622d2f2d5bd7bac5ebe33117de1dc7b70c238';
  const email = 'sal@gmail.com';
  
  console.log('=== Checking Account ===');
  console.log('Email:', email);
  console.log('Wallet:', wallet);
  console.log('');
  
  // Find user
  const user = await User.findOne({ email }).lean();
  if (!user) {
    console.log('❌ User not found!');
    await mongoose.disconnect();
    return;
  }
  
  console.log('✅ User found:');
  console.log('  ID:', user._id);
  console.log('  Name:', user.name);
  console.log('  Wallet:', user.walletAddress);
  console.log('');
  
  // Find organizations owned by this user (check both wallet formats)
  const orgs = await Organization.find({
    $or: [
      { owner: wallet },
      { owner: wallet.toLowerCase() },
      { owner: wallet.toUpperCase() }
    ]
  }).lean();
  
  console.log('=== Organizations ===');
  console.log('Count:', orgs.length);
  orgs.forEach(org => {
    console.log('  - Name:', org.name);
    console.log('    ID:', org._id);
    console.log('    Owner:', org.owner);
    console.log('');
  });
  
  // Find identities created by these organizations
  if (orgs.length > 0) {
    const orgIds = orgs.map(o => o._id);
    const identities = await Identity.find({ organizationId: { $in: orgIds } }).lean();
    
    console.log('=== Identities Created by Your Organizations ===');
    console.log('Count:', identities.length);
    identities.forEach(id => {
      console.log('  - Name:', id.name);
      console.log('    ID:', id._id);
      console.log('    Org ID:', id.organizationId);
      console.log('    Blockchain ID:', id.blockchainIdentityId);
      console.log('    Sync Status:', id.blockchainSyncStatus);
      console.log('');
    });
  } else {
    console.log('No organizations found. Checking all identities...');
    console.log('');
    
    // Check all identities to see their organization owners
    const allIdentities = await Identity.find({}).limit(5).lean();
    console.log('Sample identities (first 5):');
    for (const id of allIdentities) {
      const org = await Organization.findById(id.organizationId).lean();
      console.log('  - Identity:', id.name);
      console.log('    Org:', org?.name || 'N/A');
      console.log('    Org Owner:', org?.owner || 'N/A');
      console.log('');
    }
  }
  
  await mongoose.disconnect();
}

check();
