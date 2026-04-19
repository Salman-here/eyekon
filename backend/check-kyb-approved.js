require('dotenv').config();
const mongoose = require('mongoose');

async function checkKybApproved() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const orgsCollection = db.collection('organizations');

    // Find all organizations with approved KYB
    const kybApprovedOrgs = await orgsCollection.find({ 
      kybStatus: 'approved' 
    }).toArray();

    console.log(`\nFound ${kybApprovedOrgs.length} organizations with KYB approved:\n`);
    
    kybApprovedOrgs.forEach((org, index) => {
      console.log(`${index + 1}. ${org.name}`);
      console.log(`   ID: ${org._id}`);
      console.log(`   kybStatus: ${org.kybStatus}`);
      console.log(`   isVerified: ${org.isVerified}`);
      console.log(`   isActive: ${org.isActive}`);
      console.log('');
    });

    // Now update all KYB approved orgs to be verified
    if (kybApprovedOrgs.length > 0) {
      console.log('Updating isVerified for KYB approved organizations...');
      const result = await orgsCollection.updateMany(
        { kybStatus: 'approved', isVerified: { $ne: true } },
        { $set: { isVerified: true } }
      );
      console.log(`Updated ${result.modifiedCount} organizations to isVerified: true`);
    }

    await mongoose.disconnect();
    console.log('\nCompleted!');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkKybApproved();
