/**
 * Check Admin User in Database
 */

require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

async function checkAdmin() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    // Find admin user
    const adminUser = await usersCollection.findOne({ email: 'admin@eyekon.com' });

    if (!adminUser) {
      console.log('❌ Admin user not found in database!\n');
      console.log('Creating admin user now...\n');

      const adminPassword = 'Admin@123456';
      const hashedPassword = await bcrypt.hash(adminPassword, 10);

      const newAdmin = {
        email: 'admin@eyekon.com',
        password: hashedPassword,
        username: 'admin',
        role: 'admin',
        isEmailVerified: true,
        walletAddress: null,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const result = await usersCollection.insertOne(newAdmin);
      
      console.log('✅ Admin user created successfully!\n');
      console.log('═══════════════════════════════════════════════════════');
      console.log('📝 ADMIN CREDENTIALS:');
      console.log('═══════════════════════════════════════════════════════');
      console.log(`Email: admin@eyekon.com`);
      console.log(`Password: Admin@123456`);
      console.log(`User ID: ${result.insertedId.toString()}`);
      console.log('═══════════════════════════════════════════════════════\n');
    } else {
      console.log('✅ Admin user found in database!\n');
      console.log('User Details:');
      console.log(`   ID: ${adminUser._id}`);
      console.log(`   Email: ${adminUser.email}`);
      console.log(`   Username: ${adminUser.username}`);
      console.log(`   Role: ${adminUser.role}`);
      console.log(`   Email Verified: ${adminUser.isEmailVerified}`);
      console.log(`   Wallet: ${adminUser.walletAddress || 'None'}`);
      console.log(`   Created: ${adminUser.createdAt}\n`);

      // Test password
      console.log('🔐 Testing password...');
      const testPassword = 'Admin@123456';
      const isValid = await bcrypt.compare(testPassword, adminUser.password);
      
      if (isValid) {
        console.log('✅ Password is correct!\n');
        console.log('═══════════════════════════════════════════════════════');
        console.log('📝 LOGIN CREDENTIALS:');
        console.log('═══════════════════════════════════════════════════════');
        console.log(`Email: admin@eyekon.com`);
        console.log(`Password: Admin@123456`);
        console.log('═══════════════════════════════════════════════════════\n');
      } else {
        console.log('❌ Password does not match!\n');
        console.log('Resetting password...\n');
        
        const newHashedPassword = await bcrypt.hash(testPassword, 10);
        await usersCollection.updateOne(
          { _id: adminUser._id },
          { $set: { password: newHashedPassword, updatedAt: new Date() } }
        );
        
        console.log('✅ Password reset successfully!\n');
        console.log('═══════════════════════════════════════════════════════');
        console.log('📝 NEW LOGIN CREDENTIALS:');
        console.log('═══════════════════════════════════════════════════════');
        console.log(`Email: admin@eyekon.com`);
        console.log(`Password: Admin@123456`);
        console.log('═══════════════════════════════════════════════════════\n');
      }
    }

    // Check total users
    const totalUsers = await usersCollection.countDocuments();
    console.log(`📊 Total users in database: ${totalUsers}\n`);

  } catch (error) {
    console.error('❌ Error:', error);
    throw error;
  } finally {
    await mongoose.connection.close();
    console.log('🔌 Database connection closed');
  }
}

// Run the script
checkAdmin()
  .then(() => {
    console.log('\n✅ Script completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Script failed:', error);
    process.exit(1);
  });
