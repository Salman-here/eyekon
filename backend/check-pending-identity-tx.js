require('dotenv').config();
const mongoose = require('mongoose');

async function checkPendingIdentityTx() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    
    const identityId = '697be95226deb9ca701803ac';
    
    const txCollection = mongoose.connection.db.collection('transactions');
    const tx = await txCollection.findOne({
      identityId: new mongoose.Types.ObjectId(identityId),
      type: 'identity_creation'
    });
    
    if (tx) {
      console.log('Transaction found:');
      console.log('  Hash:', tx.transactionHash);
      console.log('  Status:', tx.status);
      console.log('  Block:', tx.blockNumber);
      console.log('  Created:', tx.createdAt);
    } else {
      console.log('No transaction found for this identity');
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkPendingIdentityTx();
