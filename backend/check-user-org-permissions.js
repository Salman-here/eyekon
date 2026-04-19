require('dotenv').config({ path: __dirname + '/.env' });
const mongoose = require('mongoose');

async function checkUserOrgPermissions() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    // Get recent users
    const users = await mongoose.connection.db.collection('users')
      .find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray();
    
    console.log('='.repeat(80));
    console.log('RECENT USERS');
    console.log('='.repeat(80));
    console.log();
    
    for (const user of users) {
      console.log(`User: ${user.email || user.name || 'Unknown'}`);
      console.log(`  ID: ${user._id}`);
      console.log(`  Role: ${user.role || 'user'}`);
      console.log(`  Wallet: ${user.walletAddress || 'Not connected'}`);
      console.log();
    }
    
    // Get organizations and their members
    const orgs = await mongoose.connection.db.collection('organizations')
      .find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray();
    
    console.log('='.repeat(80));
    console.log('ORGANIZATIONS AND MEMBERS');
    console.log('='.repeat(80));
    console.log();
    
    for (const org of orgs) {
      console.log(`Organization: ${org.name}`);
      console.log(`  ID: ${org._id}`);
      console.log(`  Owner: ${org.ownerId}`);
      console.log(`  Members: ${org.members?.length || 0}`);
      console.log();
      
      if (org.members && org.members.length > 0) {
        console.log('  Member Details:');
        for (const member of org.members) {
          const userId = member.userId?._id || member.userId;
          const user = users.find(u => u._id.toString() === userId?.toString());
          console.log(`    - ${user?.email || userId} (Role: ${member.role})`);
        }
        console.log();
      }
    }
    
    // Get credential types
    const credTypes = await mongoose.connection.db.collection('credentialtypes')
      .find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray();
    
    console.log('='.repeat(80));
    console.log('CREDENTIAL TYPES');
    console.log('='.repeat(80));
    console.log();
    
    for (const type of credTypes) {
      console.log(`Type: ${type.name}`);
      console.log(`  ID: ${type._id}`);
      console.log(`  Organization: ${type.organizationId}`);
      console.log(`  Description: ${type.description}`);
      console.log();
    }
    
    console.log('='.repeat(80));
    console.log('PERMISSION CHECK GUIDE');
    console.log('='.repeat(80));
    console.log();
    console.log('To issue credentials, a user must:');
    console.log('1. Be a member of the organization');
    console.log('2. Have role "owner" or "admin" in that organization');
    console.log('3. The organization must own the credential type');
    console.log();
    console.log('If you see a 403 error, check:');
    console.log('- Is the user a member of the organization?');
    console.log('- Does the user have "owner" or "admin" role?');
    console.log('- Does the credential type belong to this organization?');
    console.log();
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

checkUserOrgPermissions();
