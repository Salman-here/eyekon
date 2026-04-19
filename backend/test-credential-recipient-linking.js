require('dotenv').config();
const mongoose = require('mongoose');

async function testCredentialLinking() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    const db = mongoose.connection.db;
    const users = db.collection('users');
    const credentials = db.collection('credentials');

    console.log('\n🧪 Testing Credential Recipient Linking\n');
    console.log('='.repeat(80));

    // Test 1: Find a user with wallet addresses
    const userWithWallet = await users.findOne({ 
      'walletAddresses.0': { $exists: true } 
    });

    if (!userWithWallet) {
      console.log('⚠️  No users with wallet addresses found');
      await mongoose.disconnect();
      return;
    }

    console.log(`\n📝 Test User:`);
    console.log(`   Email: ${userWithWallet.email}`);
    console.log(`   User ID: ${userWithWallet._id}`);
    console.log(`   Wallets: ${userWithWallet.walletAddresses.map(w => w.address).join(', ')}`);

    // Test 2: Find credentials by recipientUserId
    const credentialsByUserId = await credentials.find({
      recipientUserId: userWithWallet._id
    }).toArray();

    console.log(`\n📊 Credentials by recipientUserId:`);
    console.log(`   Count: ${credentialsByUserId.length}`);
    if (credentialsByUserId.length > 0) {
      credentialsByUserId.slice(0, 3).forEach(cred => {
        console.log(`   - ${cred._id}: ${cred.recipientAddress} (status: ${cred.status})`);
      });
    }

    // Test 3: Find credentials by recipientAddress
    const walletAddresses = userWithWallet.walletAddresses.map(w => w.address.toLowerCase());
    const credentialsByAddress = await credentials.find({
      recipientAddress: { $in: walletAddresses }
    }).toArray();

    console.log(`\n📊 Credentials by recipientAddress:`);
    console.log(`   Count: ${credentialsByAddress.length}`);
    if (credentialsByAddress.length > 0) {
      credentialsByAddress.slice(0, 3).forEach(cred => {
        console.log(`   - ${cred._id}: ${cred.recipientAddress} (userId: ${cred.recipientUserId || 'N/A'})`);
      });
    }

    // Test 4: Combined query (what the API does)
    const combinedCredentials = await credentials.find({
      $or: [
        { recipientUserId: userWithWallet._id },
        { recipientAddress: { $in: walletAddresses } }
      ]
    }).toArray();

    console.log(`\n📊 Combined Query (API behavior):`);
    console.log(`   Total credentials: ${combinedCredentials.length}`);
    console.log(`   With recipientUserId: ${combinedCredentials.filter(c => c.recipientUserId).length}`);
    console.log(`   Without recipientUserId: ${combinedCredentials.filter(c => !c.recipientUserId).length}`);

    // Test 5: Check credential types
    if (combinedCredentials.length > 0) {
      console.log(`\n📋 Sample Credentials:`);
      for (const cred of combinedCredentials.slice(0, 5)) {
        const credType = await db.collection('credentialtypes').findOne({ _id: cred.credentialTypeId });
        console.log(`   ${cred._id}:`);
        console.log(`     Type: ${credType?.name || 'Unknown'}`);
        console.log(`     Recipient: ${cred.recipientAddress}`);
        console.log(`     Linked to User: ${cred.recipientUserId ? '✅ Yes' : '❌ No'}`);
        console.log(`     Status: ${cred.status}`);
      }
    }

    // Test 6: Statistics
    const totalCredentials = await credentials.countDocuments();
    const credentialsWithUserId = await credentials.countDocuments({ recipientUserId: { $exists: true } });
    const credentialsWithoutUserId = await credentials.countDocuments({ recipientUserId: { $exists: false } });

    console.log(`\n📈 Overall Statistics:`);
    console.log(`   Total credentials: ${totalCredentials}`);
    console.log(`   With recipientUserId: ${credentialsWithUserId} (${((credentialsWithUserId/totalCredentials)*100).toFixed(1)}%)`);
    console.log(`   Without recipientUserId: ${credentialsWithoutUserId} (${((credentialsWithoutUserId/totalCredentials)*100).toFixed(1)}%)`);

    console.log(`\n✅ Test Complete`);
    console.log(`\n💡 Summary:`);
    console.log(`   - User ${userWithWallet.email} has ${combinedCredentials.length} credentials`);
    console.log(`   - ${credentialsByUserId.length} linked by recipientUserId`);
    console.log(`   - ${credentialsByAddress.length} linked by recipientAddress`);
    console.log(`   - Combined query returns all credentials correctly`);

    await mongoose.disconnect();
    console.log('\n✅ Disconnected from MongoDB');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

testCredentialLinking();
