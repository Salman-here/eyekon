require('dotenv').config({ path: __dirname + '/.env' });
const mongoose = require('mongoose');

async function addUserToOrg() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    const userEmail = process.argv[2];
    const orgName = process.argv[3];
    const role = process.argv[4] || 'owner';
    
    if (!userEmail || !orgName) {
      console.log('Usage: node add-user-to-org.js <email> <org-name> [role]');
      console.log('Example: node add-user-to-org.js sal@gmail.com "Real product" owner');
      process.exit(1);
    }
    
    // Find user
    const user = await mongoose.connection.db.collection('users').findOne({
      email: userEmail
    });
    
    if (!user) {
      console.log(`❌ User not found: ${userEmail}`);
      process.exit(1);
    }
    
    console.log(`Found user: ${user.email} (${user._id})`);
    console.log();
    
    // Find organization
    const org = await mongoose.connection.db.collection('organizations').findOne({
      name: orgName
    });
    
    if (!org) {
      console.log(`❌ Organization not found: ${orgName}`);
      process.exit(1);
    }
    
    console.log(`Found organization: ${org.name} (${org._id})`);
    console.log();
    
    // Check if user is already a member
    const members = org.members || [];
    const isMember = members.some(m => {
      const userId = m.userId?._id || m.userId;
      return userId?.toString() === user._id.toString();
    });
    
    if (isMember) {
      console.log('⚠️  User is already a member of this organization');
      
      // Update their role
      await mongoose.connection.db.collection('organizations').updateOne(
        { 
          _id: org._id,
          'members.userId': user._id
        },
        {
          $set: {
            'members.$.role': role
          }
        }
      );
      
      console.log(`✅ Updated user role to: ${role}`);
    } else {
      console.log(`Adding user as ${role}...`);
      
      // Add user as member
      await mongoose.connection.db.collection('organizations').updateOne(
        { _id: org._id },
        {
          $push: {
            members: {
              userId: user._id,
              role: role,
              joinedAt: new Date()
            }
          }
        }
      );
      
      console.log(`✅ Added user as ${role}`);
    }
    
    // If role is owner, also set ownerId
    if (role === 'owner') {
      await mongoose.connection.db.collection('organizations').updateOne(
        { _id: org._id },
        {
          $set: {
            ownerId: user._id
          }
        }
      );
      console.log('✅ Set as organization owner');
    }
    
    console.log();
    console.log('='.repeat(80));
    console.log('✅ SUCCESS');
    console.log('='.repeat(80));
    console.log();
    console.log(`${user.email} is now a ${role} of "${org.name}"`);
    console.log('You can now issue credentials for this organization.');
    console.log();
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

addUserToOrg();
