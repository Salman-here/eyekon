const mongoose = require('mongoose');
require('dotenv').config();

const orgId = process.argv[2] || '697a2e1d35873607a8166b27';

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false }), 'organizations');
    const User = mongoose.model('User', new mongoose.Schema({}, { strict: false }), 'users');
    
    const org = await Organization.findById(orgId).lean();
    if (!org) {
      console.log(`Organization not found: ${orgId}`);
      process.exit(1);
    }
    
    console.log(`Organization: ${org.name} (ID: ${org._id})`);
    console.log(`\nMembers (${org.members?.length || 0}):`);
    
    if (org.members) {
      for (const member of org.members) {
        const user = await User.findById(member.userId).lean();
        console.log(`- ${user?.email || 'Unknown'} (Role: ${member.role}, User ID: ${member.userId})`);
      }
    }
    
    process.exit(0);
  })
  .catch(err => {
    console.error('Error:', err.message);
    process.exit(1);
  });
