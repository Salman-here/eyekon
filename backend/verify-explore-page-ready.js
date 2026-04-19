#!/usr/bin/env node
const mongoose = require('mongoose');
require('dotenv').config();

async function verifyExplorePage() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false, collection: 'identities' }));

    // Check total identities
    const total = await Identity.countDocuments({});
    console.log(`📊 Total Identities: ${total}`);

    // Check public identities
    const publicCount = await Identity.countDocuments({ visibility: 'public' });
    console.log(`🌍 Public Identities: ${publicCount}`);

    // Check active identities
    const activeCount = await Identity.countDocuments({ isActive: true });
    console.log(`✅ Active Identities: ${activeCount}`);

    // Check public AND active
    const publicActiveCount = await Identity.countDocuments({ 
      visibility: 'public', 
      isActive: true 
    });
    console.log(`🎯 Public & Active: ${publicActiveCount}`);

    // Check blockchain sync status
    const syncStats = await Identity.aggregate([
      {
        $group: {
          _id: '$blockchainSyncStatus',
          count: { $sum: 1 }
        }
      }
    ]);

    console.log('\n📡 Blockchain Sync Status:');
    syncStats.forEach(s => {
      const emoji = s._id === 'synced' ? '✅' : s._id === 'failed' ? '❌' : '⏳';
      console.log(`   ${emoji} ${s._id}: ${s.count}`);
    });

    // Check claimable identities
    const claimableCount = await Identity.countDocuments({
      visibility: 'public',
      isActive: true,
      blockchainSyncStatus: 'synced',
      blockchainIdentityId: { $exists: true, $ne: null }
    });

    console.log(`\n🎁 Claimable Identities: ${claimableCount}`);

    // Show sample claimable identities
    const claimable = await Identity.find({
      visibility: 'public',
      isActive: true,
      blockchainSyncStatus: 'synced',
      blockchainIdentityId: { $exists: true, $ne: null }
    }).limit(5).lean();

    console.log('\n🎯 Sample Claimable Identities:');
    claimable.forEach((i, idx) => {
      console.log(`   ${idx + 1}. ${i.name}`);
      console.log(`      - ID: ${i._id}`);
      console.log(`      - Blockchain ID: ${i.blockchainIdentityId}`);
      console.log(`      - Price: ${i.price === '0' ? 'FREE' : i.price + ' wei'}`);
      console.log(`      - Supply: ${i.supply || 0}/${i.maxSupply || '∞'}`);
    });

    // Final verdict
    console.log('\n' + '='.repeat(60));
    if (publicActiveCount >= 10 && claimableCount >= 5) {
      console.log('✅ EXPLORE PAGE IS READY!');
      console.log(`   - ${publicActiveCount} identities will be displayed`);
      console.log(`   - ${claimableCount} identities can be claimed`);
      console.log('\n🚀 Open http://localhost:8080/explore to see them!');
    } else {
      console.log('⚠️  EXPLORE PAGE NEEDS ATTENTION');
      if (publicActiveCount < 10) {
        console.log(`   - Only ${publicActiveCount} public & active identities`);
        console.log('   - Need at least 10 for good experience');
      }
      if (claimableCount < 5) {
        console.log(`   - Only ${claimableCount} claimable identities`);
        console.log('   - Need to sync more to blockchain');
      }
    }
    console.log('='.repeat(60));

    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

verifyExplorePage();
