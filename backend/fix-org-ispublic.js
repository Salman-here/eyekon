require('dotenv').config();
const mongoose = require('mongoose');

async function fixOrgIsPublic() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const orgsCollection = db.collection('organizations');

    // Count organizations without isPublic field
    const orgsWithoutField = await orgsCollection.countDocuments({
      isPublic: { $exists: false }
    });

    console.log(`Found ${orgsWithoutField} organizations without isPublic field`);

    if (orgsWithoutField > 0) {
      // Add isPublic: true to all organizations that don't have it
      const result = await orgsCollection.updateMany(
        { isPublic: { $exists: false } },
        { $set: { isPublic: true } }
      );

      console.log(`Updated ${result.modifiedCount} organizations with isPublic: true`);
    } else {
      console.log('All organizations already have isPublic field');
    }

    // Verify the update
    const totalOrgs = await orgsCollection.countDocuments();
    const publicOrgs = await orgsCollection.countDocuments({ isPublic: true });
    const privateOrgs = await orgsCollection.countDocuments({ isPublic: false });

    console.log('\nVisibility Summary:');
    console.log(`Total organizations: ${totalOrgs}`);
    console.log(`Public: ${publicOrgs}`);
    console.log(`Private: ${privateOrgs}`);

    await mongoose.disconnect();
    console.log('\nFix completed successfully!');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

fixOrgIsPublic();
