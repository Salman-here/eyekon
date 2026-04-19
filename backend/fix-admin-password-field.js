/**
 * Fix Admin User Password Field
 * Change 'password' to 'passwordHash'
 */

require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

async function fixAdminPassword() {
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

    console.log('📋 Current admin user fields:');
    console.log(`   Has 'password' field: ${!!adminUser.password}`);
    console.log(`   Has 'passwordHash' field: ${!!adminUser.passwordHash}\n`);

    // Check if we need to fix the field
    if (adminUser.password && !adminUser.passwordHash) {
      console.log('🔧 Fixing password field...\n');
      
      await usersCollection.updateOne(
        { _id: adminUser._id },
        {
          $set: {
            passwordHash: adminUser.password,
            name: 'Admin User',
            isActive: true,
            kycStatus: 'verified',
            walletAddresses: [],
            updatedAt: new Date()
          },
          $unset: {
            password: '',
            username: '',
            isEmailVerified: '',
            walletAddress: ''
          }
        }
      );

      console.log('✅ Admin user fixed!\n');
    } else if (adminUser.passwordHash) {
      console.log('✅ Admin user already has correct field!\n');
    } else {
      console.log('⚠️  Creating new password hash...\n');
      
      const newPassword = 'Admin@123456';
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      
      await usersCollection.updateOne(
        { _id: adminUser._id },
        {
          $set: {
            passwordHash: hashedPassword,
            name: 'Admin User',
            isActive: true,
            kycStatus: 'verified',
            walletAddresses: [],
            updatedAt: new Date()
          },
          $unset: {
            password: '',
            username: '',
            isEmailVerified: '',
            walletAddress: ''
          }
        }
      );

      console.log('✅ Password hash created!\n');
    }

    // Verify the fix
    const updatedAdmin = await usersCollection.findOne({ email: 'admin@eyekon.com' });
    
    console.log('═══════════════════════════════════════════════════════');
    console.log('📝 Updated Admin User:');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`   ID: ${updatedAdmin._id}`);
    console.log(`   Email: ${updatedAdmin.email}`);
    console.log(`   Name: ${updatedAdmin.name}`);
    console.log(`   Role: ${updatedAdmin.role}`);
    console.log(`   Has passwordHash: ${!!updatedAdmin.passwordHash}`);
    console.log(`   KYC Status: ${updatedAdmin.kycStatus}`);
    console.log(`   Is Active: ${updatedAdmin.isActive}`);
    console.log('═══════════════════════════════════════════════════════\n');

    // Test password
    console.log('🔐 Testing password...');
    const testPassword = 'Admin@123456';
    const isValid = await bcrypt.compare(testPassword, updatedAdmin.passwordHash);
    
    if (isValid) {
      console.log('✅ Password verification successful!\n');
      console.log('═══════════════════════════════════════════════════════');
      console.log('📝 LOGIN CREDENTIALS:');
      console.log('═══════════════════════════════════════════════════════');
      console.log(`Email: admin@eyekon.com`);
      console.log(`Password: Admin@123456`);
      console.log('═══════════════════════════════════════════════════════\n');
    } else {
      console.log('❌ Password verification failed!\n');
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
fixAdminPassword()
  .then(() => {
    console.log('\n✅ Script completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Script failed:', error);
    process.exit(1);
  });
