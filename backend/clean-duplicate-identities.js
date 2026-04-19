/**
 * Clean up duplicate identities with the same blockchainIdentityId
 * Keeps the one with the highest supply (most used)
 */

const mongoose = require('mongoose');
require('dotenv').config();

async function cleanDuplicates() {
  try {
    console.log('🧹 Cleaning duplicate identities...\n');

    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const identitySchema = new mongoose.Schema({}, { strict: false, collection: 'identities' });
    const Identity = mongoose.model('Identity', identitySchema);

    // Find all identities
    const allIdentities = await Identity.find({}).lean();
    console.log(`📊 Total identities in database: ${allIdentities.length}\n`);

    // Group by blockchainIdentityId
    const grouped = {};
    allIdentities.forEach(identity => {
      const blockchainId = identity.blockchainIdentityId;
      if (!blockchainId) return;
      
      if (!grouped[blockchainId]) {
        grouped[blockchainId] = [];
      }
      grouped[blockchainId].push(identity);
    });

    // Find duplicates
    const duplicates = Object.entries(grouped).filter(([_, identities]) => identities.length > 1);
    
    if (duplicates.length === 0) {
      console.log('✅ No duplicates found!\n');
      await mongoose.disconnect();
      return;
    }

    console.log(`⚠️  Found ${duplicates.length} blockchain IDs with duplicates:\n`);

    let totalDeleted = 0;

    for (const [blockchainId, identities] of duplicates) {
      console.log(`📋 Blockchain ID ${blockchainId} has ${identities.length} duplicates:`);
      
      // Sort by supply (descending) and createdAt (ascending - keep oldest with highest supply)
      identities.sort((a, b) => {
        if (b.supply !== a.supply) {
          return b.supply - a.supply; // Higher supply first
        }
        return new Date(a.createdAt) - new Date(b.createdAt); // Older first
      });

      // Keep the first one (highest supply, oldest)
      const toKeep = identities[0];
      const toDelete = identities.slice(1);

      console.log(`   ✅ KEEPING: ${toKeep.name} (supply: ${toKeep.supply}, _id: ${toKeep._id})`);
      
      for (const identity of toDelete) {
        console.log(`   ❌ DELETING: ${identity.name} (supply: ${identity.supply}, _id: ${identity._id})`);
        await Identity.deleteOne({ _id: identity._id });
        totalDeleted++;
      }
      
      console.log('');
    }

    console.log(`\n✅ Cleanup complete!`);
    console.log(`   Deleted: ${totalDeleted} duplicate identities`);
    console.log(`   Remaining: ${allIdentities.length - totalDeleted} identities\n`);

  } catch (error) {
    console.error('❌ Error:', error);
  } finally {
    await mongoose.disconnect();
  }
}

cleanDuplicates();
