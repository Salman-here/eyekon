#!/usr/bin/env node
const mongoose = require('mongoose');
require('dotenv').config();

async function fixIdentityActiveStatus() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false, collection: 'identities' }));

    // Update all identities to set isActive = true if not set
    const result = await Identity.updateMany(
      { isActive: { $exists: false } },
      { $set: { isActive: true } }
    );

    console.log(`Updated ${result.modifiedCount} identities to set isActive = true`);

    // Show current status
    const stats = await Identity.aggregate([
      {
        $group: {
          _id: '$isActive',
          count: { $sum: 1 }
        }
      }
    ]);

    console.log('\nIdentity active status breakdown:');
    stats.forEach(s => console.log(`  isActive=${s._id}: ${s.count}`));

    await mongoose.disconnect();
    console.log('\nDone!');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

fixIdentityActiveStatus();
