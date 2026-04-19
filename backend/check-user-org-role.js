const mongoose = require('mongoose');
require('dotenv').config();

const userEmail = 'sal@gmail.com'; // Change this to your email

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  
  const user = await User.findOne({ email: userEmail });
  
  if (!user) {
    console.log('User not found:', userEmail);
    process.exit(1);
  }
  
  console.log('User:', user.email);
  console.log('User ID:', user._id);
  console.log('');
  
  // Find all organizations
  const orgs = await Organization.find({});
  
  console.log('Checking organizations...\n');
  
  for (const org of orgs) {
    console.log('Organization:', org.name);
    console.log('  ID:', org._id);
    console.log('  Verified:', org.isVerified);
    
    // Check if user is in members array
    const member = org.members?.find(m => m.userId?.toString() === user._id.toString());
    
    if (member) {
      console.log('  ✅ User is a member');
      console.log('  Role:', member.role);
      console.log('  Permissions:', member.permissions);
    } else {
      console.log('  ❌ User is NOT a member');
      
      // Check if user is the creator
      if (org.createdBy?.toString() === user._id.toString()) {
        console.log('  ⚠️  User is the CREATOR but not in members array!');
      }
    }
    console.log('');
  }
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
