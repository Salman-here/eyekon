const mongoose = require('mongoose');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';

async function checkTransactions() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');

    const Transaction = mongoose.model('BlockchainTransaction', new mongoose.Schema({}, { strict: false, collection: 'blockchaintransactions' }));
    
    const txs = await Transaction.find({}).sort({ createdAt: -1 }).limit(20);
    
    console.log('\n=== RECENT BLOCKCHAIN TRANSACTIONS ===\n');
    console.log(`Total transactions: ${txs.length}\n`);
    
    for (const tx of txs) {
      console.log(`Type: ${tx.type}`);
      console.log(`Hash: ${tx.hash}`);
      console.log(`Status: ${tx.status}`);
      console.log(`Entity ID: ${tx.entityId || 'NOT SET'}`);
      console.log(`Wallet: ${tx.walletAddress}`);
      console.log(`Created: ${tx.createdAt}`);
      if (tx.metadata) {
        console.log(`Metadata:`, JSON.stringify(tx.metadata, null, 2));
      }
      console.log('---');
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkTransactions();
