const mongoose = require('mongoose');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';

async function checkInvitations() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    // Get all invitations
    const Invitation = mongoose.model('Invitation', new mongoose.Schema({}, { strict: false }));
    const invitations = await Invitation.find({}).sort({ createdAt: -1 }).limit(10);

    console.log(`\n📧 Total invitations: ${invitations.length}`);
    console.log('\nRecent invitations:');
    invitations.forEach((inv, i) => {
      console.log(`\n${i + 1}. Invitation:`);
      console.log(`   ID: ${inv._id}`);
      console.log(`   Token: ${inv.token}`);
      console.log(`   Type: ${inv.type}`);
      console.log(`   Status: ${inv.status}`);
      console.log(`   Recipient: ${inv.recipientAddress || 'N/A'}`);
      console.log(`   Created: ${inv.createdAt}`);
      console.log(`   Expires: ${inv.expiresAt || 'Never'}`);
    });

    // Get all users
    const User = mongoose.model('User', new mongoose.Schema({}, { strict: false }));
    const users = await User.find({}).select('email _id');
    
    console.log(`\n\n👥 Total users: ${users.length}`);
    console.log('\nUsers:');
    users.forEach((user, i) => {
      console.log(`${i + 1}. ${user.email} (ID: ${user._id})`);
    });

    // Get all notifications
    const Notification = mongoose.model('Notification', new mongoose.Schema({}, { strict: false }));
    const notifications = await Notification.find({}).sort({ createdAt: -1 }).limit(10);
    
    console.log(`\n\n🔔 Total notifications: ${notifications.length}`);
    console.log('\nRecent notifications:');
    notifications.forEach((notif, i) => {
      console.log(`\n${i + 1}. Notification:`);
      console.log(`   Title: ${notif.title}`);
      console.log(`   Message: ${notif.message}`);
      console.log(`   User ID: ${notif.userId}`);
      console.log(`   Type: ${notif.type}`);
      console.log(`   Read: ${notif.isRead}`);
      console.log(`   Created: ${notif.createdAt}`);
    });

    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

checkInvitations();
