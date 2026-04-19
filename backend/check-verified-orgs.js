require('dotenv').config();
const mongoose = require('mongoose');

async function checkVerifiedOrgs() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const orgsCollection = db.collection('organizations');

    // Find all verified organizations
    const verifiedOrgs = await orgsCollection.find({ isVerified: true }).toArray();

    console.log(`\nFound ${verifiedOrgs.length} verified organizations:\n`);
    
    verifiedOrgs.forEach((org, index) => {
      console.log(`${index + 1}. ${org.name}`);
      console.log(`   ID: ${org._id}`);
      console.log(`   isVerified: ${org.isVerified}`);
      console.log(`   isActive: ${org.isActive}`);
      console.log(`   Owner: ${org.ownerUserId}`);
      console.log('');
    });

    // Also check for any other verification-related fields
    const orgWithKyb = await orgsCollection.findOne({ kybStatus: 'approved' });
    if (orgWithKyb) {
      console.log('\nFound organization with KYB approved:');
      console.log(`Name: ${orgWithKyb.name}`);
      console.log(`kybStatus: ${orgWithKyb.kybStatus}`);
      console.log(`isVerified: ${orgWithKyb.isVerified}`);
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkVerifiedOrgs();
