require('dotenv').config({ path: __dirname + '/.env' });
const mongoose = require('mongoose');

async function fixMemberCollection() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    const userEmail = 'sal@gmail.com';
    const orgName = 'Real product';
    
    // Find user
    const user = await mongoose.connection.db.collection('users').findOne({
      email: userEmail
    });
    
    if (!user) {
      console.log(`❌ User not found: ${userEmail}`);
      process.exit(1);
    }
    
    console.log(`Found user: ${user.email} (${user._id})`);
    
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
    
    // Check if member exists in organizationmembers collection
    const existingMember = await mongoose.connection.db.collection('organizationmembers').findOne({
      organizationId: org._id,
      userId: user._id
    });
    
    if (existingMember) {
      console.log('✅ Member already exists in organizationmembers collection');
      console.log(`   Role: ${existingMember.role}`);
      
      // Update role to owner if needed
      if (existingMember.role !== 'owner') {
        await mongoose.connection.db.collection('organizationmembers').updateOne(
          { _id: existingMember._id },
          { $set: { role: 'owner' } }
        );
        console.log('✅ Updated role to owner');
      }
    } else {
      console.log('Adding member to organizationmembers collection...');
      
      // Add to organizationmembers collection
      await mongoose.connection.db.collection('organizationmembers').insertOne({
        organizationId: org._id,
        userId: user._id,
        role: 'owner',
        joinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date()
      });
      
      console.log('✅ Added member to organizationmembers collection');
    }
    
    console.log();
    console.log('='.repeat(80));
    console.log('✅ SUCCESS');
    console.log('='.repeat(80));
    console.log();
    console.log(`${user.email} is now properly configured as owner of "${org.name}"`);
    console.log('You can now issue credentials!');
    console.log();
    console.log('IMPORTANT: Logout and login again to refresh your session.');
    console.log();
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

fixMemberCollection();
