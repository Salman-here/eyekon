/**
 * Clean Admin Wallet Connection
 * Remove any wallet addresses from admin account
 */

require('dotenv').config();
const mongoose = require('mongoose');

async function cleanAdminWallet() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    // Find admin user
    const adminUser = await usersCollection.findOne({ email: 'admin@eyekon.com' });

    if (!adminUser) {
      console.log('❌ Admin user not found!\n');
      return;
    }

    console.log('📋 Current admin user:');
    console.log(`   Email: ${adminUser.email}`);
    console.log(`   Wallet Addresses: ${JSON.stringify(adminUser.walletAddresses || [])}\n`);

    // Clean wallet addresses
    console.log('🧹 Cleaning wallet addresses...\n');
    
    await usersCollection.updateOne(
      { _id: adminUser._id },
      {
        $set: {
          walletAddresses: [],
          primaryIdentityId: null,
          updatedAt: new Date()
        }
      }
    );

    console.log('✅ Admin wallet addresses cleaned!\n');

    // Verify the cleanup
    const updatedAdmin = await usersCollection.findOne({ email: 'admin@eyekon.com' });
    
    console.log('═══════════════════════════════════════════════════════');
    console.log('📝 Updated Admin User:');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`   ID: ${updatedAdmin._id}`);
    console.log(`   Email: ${updatedAdmin.email}`);
    console.log(`   Name: ${updatedAdmin.name}`);
    console.log(`   Role: ${updatedAdmin.role}`);
    console.log(`   Wallet Addresses: ${JSON.stringify(updatedAdmin.walletAddresses)}`);
    console.log(`   Primary Identity: ${updatedAdmin.primaryIdentityId || 'None'}`);
    console.log('═══════════════════════════════════════════════════════\n');

    console.log('✅ Admin account is now clean with no wallet connections!\n');

  } catch (error) {
    console.error('❌ Error:', error);
    throw error;
  } finally {
    await mongoose.connection.close();
    console.log('🔌 Database connection closed');
  }
}

// Run the script
cleanAdminWallet()
  .then(() => {
    console.log('\n✅ Script completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Script failed:', error);
    process.exit(1);
  });
