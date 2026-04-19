/**
 * Search for Wallet Address in Database
 */

require('dotenv').config();
const mongoose = require('mongoose');

const WALLET_TO_SEARCH = '0xe6dfcdfec1c431d77c046d3d2a3cedce27407541';

async function searchWallet() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const db = mongoose.connection.db;
    
    console.log(`🔍 Searching for wallet: ${WALLET_TO_SEARCH}\n`);

    // Search in users collection
    console.log('📋 Checking users collection...');
    const usersCollection = db.collection('users');
    const usersWithWallet = await usersCollection.find({
      'walletAddresses.address': WALLET_TO_SEARCH.toLowerCase()
    }).toArray();

    if (usersWithWallet.length > 0) {
      console.log(`✅ Found ${usersWithWallet.length} user(s) with this wallet:\n`);
      usersWithWallet.forEach((user, index) => {
        console.log(`User ${index + 1}:`);
        console.log(`   ID: ${user._id}`);
        console.log(`   Email: ${user.email}`);
        console.log(`   Name: ${user.name}`);
        console.log(`   Role: ${user.role}`);
        console.log(`   Wallets: ${JSON.stringify(user.walletAddresses)}\n`);
      });
    } else {
      console.log('❌ No users found with this wallet\n');
    }

    // Search in organizations collection
    console.log('📋 Checking organizations collection...');
    const orgsCollection = db.collection('organizations');
    const orgsWithWallet = await orgsCollection.find({
      walletAddress: WALLET_TO_SEARCH.toLowerCase()
    }).toArray();

    if (orgsWithWallet.length > 0) {
      console.log(`✅ Found ${orgsWithWallet.length} organization(s) with this wallet:\n`);
      orgsWithWallet.forEach((org, index) => {
        console.log(`Organization ${index + 1}:`);
        console.log(`   ID: ${org._id}`);
        console.log(`   Name: ${org.name}`);
        console.log(`   Wallet: ${org.walletAddress}\n`);
      });
    } else {
      console.log('❌ No organizations found with this wallet\n');
    }

    // Search in identities collection
    console.log('📋 Checking identities collection...');
    const identitiesCollection = db.collection('identities');
    const identitiesWithWallet = await identitiesCollection.find({
      creatorWallet: WALLET_TO_SEARCH.toLowerCase()
    }).toArray();

    if (identitiesWithWallet.length > 0) {
      console.log(`✅ Found ${identitiesWithWallet.length} identit(ies) created by this wallet:\n`);
      identitiesWithWallet.forEach((identity, index) => {
        console.log(`Identity ${index + 1}:`);
        console.log(`   ID: ${identity._id}`);
        console.log(`   Name: ${identity.name}`);
        console.log(`   Creator Wallet: ${identity.creatorWallet}\n`);
      });
    } else {
      console.log('❌ No identities found with this wallet\n');
    }

    console.log('═══════════════════════════════════════════════════════');
    console.log('Summary:');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`Wallet: ${WALLET_TO_SEARCH}`);
    console.log(`Users: ${usersWithWallet.length}`);
    console.log(`Organizations: ${orgsWithWallet.length}`);
    console.log(`Identities: ${identitiesWithWallet.length}`);
    console.log('═══════════════════════════════════════════════════════\n');

    if (usersWithWallet.length === 0 && orgsWithWallet.length === 0 && identitiesWithWallet.length === 0) {
      console.log('💡 This wallet is not in the database.');
      console.log('   It\'s likely just connected in your browser (MetaMask/wallet extension).\n');
    }

  } catch (error) {
    console.error('❌ Error:', error);
    throw error;
  } finally {
    await mongoose.connection.close();
    console.log('🔌 Database connection closed');
  }
}

// Run the script
searchWallet()
  .then(() => {
    console.log('\n✅ Script completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Script failed:', error);
    process.exit(1);
  });
