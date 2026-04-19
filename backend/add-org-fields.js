require('dotenv').config();
const mongoose = require('mongoose');

async function addOrgFields() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const orgsCollection = db.collection('organizations');

    // Count organizations without the new fields
    const orgsWithoutFields = await orgsCollection.countDocuments({
      $or: [
        { isActive: { $exists: false } },
        { isVerified: { $exists: false } }
      ]
    });

    console.log(`Found ${orgsWithoutFields} organizations without new fields`);

    if (orgsWithoutFields > 0) {
      // Add isActive: true and isVerified: false to all organizations that don't have them
      const result = await orgsCollection.updateMany(
        {
          $or: [
            { isActive: { $exists: false } },
            { isVerified: { $exists: false } }
          ]
        },
        {
          $set: {
            isActive: true,
            isVerified: false
          }
        }
      );

      console.log(`Updated ${result.modifiedCount} organizations`);
    } else {
      console.log('All organizations already have the new fields');
    }

    // Verify the update
    const totalOrgs = await orgsCollection.countDocuments();
    const activeOrgs = await orgsCollection.countDocuments({ isActive: true });
    const verifiedOrgs = await orgsCollection.countDocuments({ isVerified: true });

    console.log('\nOrganization Status Summary:');
    console.log(`Total organizations: ${totalOrgs}`);
    console.log(`Active organizations: ${activeOrgs}`);
    console.log(`Verified organizations: ${verifiedOrgs}`);

    await mongoose.disconnect();
    console.log('\nMigration completed successfully!');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

addOrgFields();
