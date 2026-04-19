const mongoose = require('mongoose');
require('dotenv').config();

async function listAll() {
  try {
    const uri = process.env.MONGODB_URI;
    await mongoose.connect(uri, { readPreference: 'primary' });
    console.log('📋 All Collections in Database:\n');
    console.log('='.repeat(80));

    const db = mongoose.connection.db;
    const collections = await db.listCollections().toArray();
    
    console.log(`\nTotal: ${collections.length} collections\n`);
    
    // Group by type
    const syncCollections = [];
    const otherCollections = [];
    
    for (const coll of collections) {
      if (coll.name.toLowerCase().includes('sync')) {
        syncCollections.push(coll.name);
      } else {
        otherCollections.push(coll.name);
      }
    }
    
    if (syncCollections.length > 0) {
      console.log('🔄 SYNC-RELATED COLLECTIONS:');
      for (const name of syncCollections.sort()) {
        const count = await db.collection(name).countDocuments();
        const marker = name === 'blockchainsyncs' ? ' ✅ (CORRECT)' : (count > 0 ? ' ❌ (EXTRA - DELETE)' : ' (empty)');
        console.log(`   ${name}: ${count} documents${marker}`);
      }
      console.log('');
    }
    
    console.log('📦 OTHER COLLECTIONS:');
    for (const name of otherCollections.sort()) {
      const count = await db.collection(name).countDocuments();
      console.log(`   ${name}: ${count} documents`);
    }
    
    console.log('\n' + '='.repeat(80));
    
    // Check for duplicates
    if (syncCollections.length > 1) {
      console.log('\n⚠️  WARNING: Multiple sync collections found!');
      console.log('   Keep only: blockchainsyncs');
      console.log('   Delete: ' + syncCollections.filter(n => n !== 'blockchainsyncs').join(', '));
    } else {
      console.log('\n✅ Good! Only one sync collection: blockchainsyncs');
    }
    
    await mongoose.disconnect();

  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

listAll();
