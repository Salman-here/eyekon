/**
 * Migration: Add role field to users and create admin user
 * Date: 2026-01-24
 */

const bcrypt = require('bcrypt');

module.exports = {
  async up(db, client) {
    // Add role field to all existing users (default to 'user')
    await db.collection('users').updateMany(
      { role: { $exists: false } },
      { $set: { role: 'user' } }
    );

    // Create admin user if it doesn't exist
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@eyekon.platform';
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123456';

    const existingAdmin = await db.collection('users').findOne({ email: adminEmail });

    if (!existingAdmin) {
      const passwordHash = await bcrypt.hash(adminPassword, 10);

      await db.collection('users').insertOne({
        email: adminEmail,
        passwordHash,
        name: 'Platform Administrator',
        bio: 'System administrator account',
        avatarUrl: null,
        walletAddresses: [],
        primaryIdentityId: null,
        kycStatus: 'approved',
        kycSubmittedAt: null,
        kycReviewedAt: null,
        role: 'superadmin',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      console.log(`✅ Admin user created: ${adminEmail}`);
      console.log(`⚠️  Default password: ${adminPassword}`);
      console.log(`⚠️  CHANGE THIS PASSWORD IMMEDIATELY IN PRODUCTION!`);
    } else {
      console.log(`ℹ️  Admin user already exists: ${adminEmail}`);
    }

    // Create index on role field
    await db.collection('users').createIndex({ role: 1 });

    console.log('✅ Migration completed: User roles added');
  },

  async down(db, client) {
    // Remove role field from all users
    await db.collection('users').updateMany(
      {},
      { $unset: { role: '' } }
    );

    // Remove admin user
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@eyekon.platform';
    await db.collection('users').deleteOne({ email: adminEmail });

    // Drop role index
    await db.collection('users').dropIndex({ role: 1 });

    console.log('✅ Migration rolled back: User roles removed');
  }
};
