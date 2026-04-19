const mongoose = require('mongoose');
require('dotenv').config();

// Get user email from command line argument
const userEmail = process.argv[2] || 'admin@eyekon.platform';

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    const User = mongoose.model('User', new mongoose.Schema({}, { strict: false }), 'users');
    const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false }), 'organizations');
    
    const user = await User.findOne({ email: userEmail }).lean();
    if (!user) {
      console.log(`User not found: ${userEmail}`);
      process.exit(1);
    }
    
    console.log(`User: ${user.email} (ID: ${user._id})`);
    
    // Find organizations where user is a member
    const orgs = await Organization.find({
      'members.userId': user._id
    }).lean();
    
    console.log(`\nUser's organizations (${orgs.length}):`);
    orgs.forEach(org => {
      const member = org.members.find(m => m.userId.toString() === user._id.toString());
      console.log(`- ${org.name} (ID: ${org._id}, Role: ${member?.role})`);
    });
    
    // Check the latest identity's organization
    const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false }), 'identities');
    const latestIdentity = await Identity.findOne().sort({ createdAt: -1 }).lean();
    
    if (latestIdentity) {
      console.log(`\nLatest identity organization: ${latestIdentity.organizationId}`);
      const isUserOrg = orgs.some(org => org._id.toString() === latestIdentity.organizationId.toString());
      console.log(`Is this one of user's orgs? ${isUserOrg ? 'YES' : 'NO'}`);
    }
    
    process.exit(0);
  })
  .catch(err => {
    console.error('Error:', err.message);
    process.exit(1);
  });
