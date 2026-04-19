require('dotenv').config();
const mongoose = require('mongoose');

async function fixAttestationIdIndex() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected!\n');

    const db = mongoose.connection.db;
    const collection = db.collection('credentials');

    // Get current indexes
    console.log('Current indexes on credentials collection:');
    const indexes = await collection.indexes();
    indexes.forEach(index => {
      console.log(`  - ${index.name}: ${JSON.stringify(index.key)}, sparse: ${index.sparse || false}, unique: ${index.unique || false}`);
    });

    // Check if attestationId_1 index exists
    const attestationIdIndex = indexes.find(idx => idx.name === 'attestationId_1');
    
    if (attestationIdIndex) {
      console.log('\n📋 Found attestationId_1 index');
      console.log(`   Sparse: ${attestationIdIndex.sparse || false}`);
      console.log(`   Unique: ${attestationIdIndex.unique || false}`);

      if (!attestationIdIndex.sparse) {
        console.log('\n⚠️  Index is NOT sparse - this causes duplicate key errors for null values');
        console.log('🔧 Dropping old index...');
        
        await collection.dropIndex('attestationId_1');
        console.log('✅ Old index dropped');

        console.log('🔧 Creating new sparse unique index...');
        await collection.createIndex(
          { attestationId: 1 },
          { 
            unique: true, 
            sparse: true,
            name: 'attestationId_1'
          }
        );
        console.log('✅ New sparse unique index created');

        // Verify
        const newIndexes = await collection.indexes();
        const newAttestationIdIndex = newIndexes.find(idx => idx.name === 'attestationId_1');
        console.log('\n✅ Verification:');
        console.log(`   Sparse: ${newAttestationIdIndex.sparse}`);
        console.log(`   Unique: ${newAttestationIdIndex.unique}`);
      } else {
        console.log('\n✅ Index is already sparse - no changes needed');
      }
    } else {
      console.log('\n⚠️  attestationId_1 index not found');
      console.log('🔧 Creating sparse unique index...');
      
      await collection.createIndex(
        { attestationId: 1 },
        { 
          unique: true, 
          sparse: true,
          name: 'attestationId_1'
        }
      );
      console.log('✅ Sparse unique index created');
    }

    // Show final indexes
    console.log('\n=== FINAL INDEXES ===');
    const finalIndexes = await collection.indexes();
    finalIndexes.forEach(index => {
      console.log(`  - ${index.name}: ${JSON.stringify(index.key)}, sparse: ${index.sparse || false}, unique: ${index.unique || false}`);
    });

    await mongoose.disconnect();
    console.log('\n✅ Done! You can now create multiple draft credentials.');
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

fixAttestationIdIndex();
