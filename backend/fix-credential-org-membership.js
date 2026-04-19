const mongoose = require('mongoose');
require('dotenv').config();

const userEmail = 'sal@gmail.com';
const orgName = 'credential ORG';

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  const OrganizationMember = mongoose.model('OrganizationMember', new mongoose.Schema({}, { strict: false, collection: 'organizationmembers' }));
  
  const user = await User.findOne({ email: userEmail });
  
  if (!user) {
    console.log('User not found:', userEmail);
    process.exit(1);
  }
  
  console.log('User:', user.email);
  console.log('User ID:', user._id);
  console.log('');
  
  // Find the credential ORG
  const org = await Organization.findOne({ name: orgName });
  
  if (!org) {
    console.log('Organization not found:', orgName);
    process.exit(1);
  }
  
  console.log('Organization:', org.name);
  console.log('Organization ID:', org._id);
  console.log('Verified:', org.isVerified);
  console.log('');
  
  // Check if user is already a member in the organizationmembers collection
  const existingMember = await OrganizationMember.findOne({
    organizationId: org._id,
    userId: user._id
  });
  
  if (existingMember) {
    console.log('User is already a member with role:', existingMember.role);
    
    // Update role to owner if not already
    if (existingMember.role !== 'owner') {
      existingMember.role = 'owner';
      await existingMember.save();
      console.log('✅ Updated user role to owner');
    }
  } else {
    // Add user as owner in the organizationmembers collection
    const newMember = new OrganizationMember({
      organizationId: org._id,
      userId: user._id,
      role: 'owner',
      addedAt: new Date(),
      addedBy: user._id
    });
    
    await newMember.save();
    console.log('✅ Added user as owner to organization');
  }
  
  // Verify the fix
  const member = await OrganizationMember.findOne({
    organizationId: org._id,
    userId: user._id
  });
  
  console.log('');
  console.log('Verification:');
  console.log('  User is member:', !!member);
  console.log('  Role:', member?.role);
  console.log('');
  console.log('✅ Fix complete! You can now issue credentials from this organization.');
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
