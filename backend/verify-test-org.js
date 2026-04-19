require('dotenv').config();
const mongoose = require('mongoose');

async function verifyTestOrg() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const orgsCollection = db.collection('organizations');

    // Find the first organization and verify it for testing
    const org = await orgsCollection.findOne({ name: /Test Organization E2E/i });

    if (org) {
      console.log(`\nVerifying organization: ${org.name}`);
      
      const result = await orgsCollection.updateOne(
        { _id: org._id },
        { $set: { isVerified: true } }
      );

      console.log(`Updated ${result.modifiedCount} organization`);
      
      // Verify the update
      const updatedOrg = await orgsCollection.findOne({ _id: org._id });
      console.log(`\nOrganization "${updatedOrg.name}" is now verified: ${updatedOrg.isVerified}`);
    } else {
      console.log('No test organization found');
    }

    await mongoose.disconnect();
    console.log('\nCompleted!');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

verifyTestOrg();
