/**
 * Complete Database Reset and Admin Creation Script
 * 
 * This script will:
 * 1. Drop all collections (users, organizations, identities, credentials, etc.)
 * 2. Create a fresh admin user
 * 3. Output admin credentials to update .env file
 */

require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

// Collection names to drop
const COLLECTIONS_TO_DROP = [
  'users',
  'organizations',
  'organizationmembers',
  'identities',
  'identityownerships',
  'credentials',
  'credentialtypes',
  'timelines',
  'transactions',
  'notifications',
  'activities',
  'invitations',
  'exclusivecontents',
  'contactmessages',
  'refreshtokens',
  'blockchainsyncs'
];

async function resetDatabase() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const db = mongoose.connection.db;

    // Get all existing collections
    const collections = await db.listCollections().toArray();
    const existingCollectionNames = collections.map(c => c.name);

    console.log('📋 Existing collections:', existingCollectionNames.join(', '));
    console.log('\n🗑️  Starting database cleanup...\n');

    // Drop all collections
    for (const collectionName of COLLECTIONS_TO_DROP) {
      if (existingCollectionNames.includes(collectionName)) {
        await db.collection(collectionName).drop();
        console.log(`   ✓ Dropped: ${collectionName}`);
      } else {
        console.log(`   ⊘ Skipped: ${collectionName} (doesn't exist)`);
      }
    }

    console.log('\n✅ Database cleanup complete!\n');

    // Create new admin user
    console.log('👤 Creating new admin user...\n');

    const adminEmail = 'admin@eyekon.com';
    const adminPassword = 'Admin@123456';
    const adminWallet = '0x0000000000000000000000000000000000000000'; // Placeholder

    const hashedPassword = await bcrypt.hash(adminPassword, 10);

    const adminUser = {
      email: adminEmail,
      passwordHash: hashedPassword, // Changed from 'password' to 'passwordHash'
      name: 'Admin User',
      username: 'admin',
      role: 'admin',
      isActive: true,
      kycStatus: 'verified',
      walletAddresses: [],
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await db.collection('users').insertOne(adminUser);
    
    console.log('✅ Admin user created successfully!\n');
    console.log('═══════════════════════════════════════════════════════');
    console.log('📝 ADMIN CREDENTIALS - Add these to your .env file:');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`ADMIN_EMAIL=${adminEmail}`);
    console.log(`ADMIN_PASSWORD=${adminPassword}`);
    console.log(`ADMIN_USER_ID=${result.insertedId.toString()}`);
    console.log('═══════════════════════════════════════════════════════\n');

    console.log('🔐 Login Credentials:');
    console.log(`   Email: ${adminEmail}`);
    console.log(`   Password: ${adminPassword}`);
    console.log('\n✨ Database reset complete! You can now start fresh.\n');

    return {
      email: adminEmail,
      password: adminPassword,
      userId: result.insertedId.toString()
    };

  } catch (error) {
    console.error('❌ Error during database reset:', error);
    throw error;
  } finally {
    await mongoose.connection.close();
    console.log('🔌 Database connection closed');
  }
}

// Run the script
resetDatabase()
  .then((adminCredentials) => {
    console.log('\n✅ Script completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Script failed:', error);
    process.exit(1);
  });
