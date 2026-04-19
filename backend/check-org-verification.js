require('dotenv').config();
const mongoose = require('mongoose');

async function checkOrgVerification() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const orgsCollection = db.collection('organizations');

    // Get sample organizations
    const orgs = await orgsCollection.find().limit(5).toArray();

    console.log('\nSample Organizations:');
    orgs.forEach((org, index) => {
      console.log(`\n${index + 1}. ${org.name}`);
      console.log(`   ID: ${org._id}`);
      console.log(`   isActive: ${org.isActive}`);
      console.log(`   isVerified: ${org.isVerified}`);
      console.log(`   isPublic: ${org.isPublic}`);
      console.log(`   blockchainSyncStatus: ${org.blockchainSyncStatus}`);
      console.log(`   ownerUserId: ${org.ownerUserId}`);
    });

    // Count verification status
    const totalOrgs = await orgsCollection.countDocuments();
    const verifiedOrgs = await orgsCollection.countDocuments({ isVerified: true });
    const unverifiedOrgs = await orgsCollection.countDocuments({ isVerified: false });

    console.log('\n\nVerification Summary:');
    console.log(`Total organizations: ${totalOrgs}`);
    console.log(`Verified: ${verifiedOrgs}`);
    console.log(`Not Verified: ${unverifiedOrgs}`);

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkOrgVerification();
