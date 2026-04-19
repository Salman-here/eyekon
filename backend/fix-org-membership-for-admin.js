require('dotenv').config({ path: __dirname + '/.env' });
const mongoose = require('mongoose');

async function fixOrgMembership() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    // Get the superadmin user
    const admin = await mongoose.connection.db.collection('users').findOne({
      role: 'superadmin'
    });
    
    if (!admin) {
      console.log('❌ No superadmin user found');
      process.exit(1);
    }
    
    console.log(`Found superadmin: ${admin.email} (${admin._id})`);
    console.log();
    
    // Get all organizations
    const orgs = await mongoose.connection.db.collection('organizations')
      .find({})
      .toArray();
    
    console.log(`Found ${orgs.length} organizations`);
    console.log();
    
    let fixed = 0;
    
    for (const org of orgs) {
      console.log(`Checking organization: ${org.name} (${org._id})`);
      
      // Check if admin is already a member
      const members = org.members || [];
      const isMember = members.some(m => {
        const userId = m.userId?._id || m.userId;
        return userId?.toString() === admin._id.toString();
      });
      
      if (!isMember) {
        console.log(`  Adding superadmin as owner...`);
        
        // Add admin as owner
        await mongoose.connection.db.collection('organizations').updateOne(
          { _id: org._id },
          {
            $set: {
              ownerId: admin._id
            },
            $push: {
              members: {
                userId: admin._id,
                role: 'owner',
                joinedAt: new Date()
              }
            }
          }
        );
        
        fixed++;
        console.log(`  ✅ Fixed`);
      } else {
        console.log(`  Already a member`);
      }
      console.log();
    }
    
    console.log('='.repeat(80));
    console.log(`✅ Fixed ${fixed} organizations`);
    console.log('='.repeat(80));
    console.log();
    console.log('The superadmin user is now an owner of all organizations.');
    console.log('You can now issue credentials for any organization.');
    console.log();
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

fixOrgMembership();
