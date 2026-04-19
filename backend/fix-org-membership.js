const mongoose = require('mongoose');
require('dotenv').config();

const orgId = '697a2e1d35873607a8166b27';
const userId = '697a2c5c35873607a81668e1'; // sal@gmail.com

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false }), 'organizations');
    
    const org = await Organization.findById(orgId);
    if (!org) {
      console.log('Organization not found');
      process.exit(1);
    }
    
    console.log(`Organization: ${org.name}`);
    console.log(`Current members: ${org.members?.length || 0}`);
    
    // Add user as owner if not already a member
    if (!org.members) {
      org.members = [];
    }
    
    const existingMember = org.members.find(m => m.userId.toString() === userId);
    if (existingMember) {
      console.log('User is already a member');
    } else {
      org.members.push({
        userId: new mongoose.Types.ObjectId(userId),
        role: 'owner',
        joinedAt: new Date()
      });
      await org.save();
      console.log('Added user as owner');
    }
    
    console.log(`Updated members: ${org.members.length}`);
    process.exit(0);
  })
  .catch(err => {
    console.error('Error:', err.message);
    process.exit(1);
  });
