const mongoose = require('mongoose');
require('dotenv').config();

async function checkKycApprovedUser() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const User = mongoose.model('User', new mongoose.Schema({}, { strict: false }), 'users');

    // Find users with approved KYC status
    const approvedUsers = await User.find({ kycStatus: 'approved' }).lean();
    
    console.log('\n=== APPROVED KYC USERS ===');
    console.log(`Total approved users: ${approvedUsers.length}`);
    
    if (approvedUsers.length > 0) {
      approvedUsers.forEach((user, index) => {
        console.log(`\n--- User ${index + 1} ---`);
        console.log(`Email: ${user.email}`);
        console.log(`KYC Status: ${user.kycStatus}`);
        console.log(`KYC Submitted At: ${user.kycSubmittedAt}`);
        console.log(`KYC Reviewed At: ${user.kycReviewedAt}`);
        console.log(`KYC Data:`, user.kycData);
      });
    }

    // Check today's approvals
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const approvedToday = await User.countDocuments({
      kycStatus: 'approved',
      kycReviewedAt: { $gte: today },
    });
    
    console.log(`\n=== TODAY'S STATS ===`);
    console.log(`Today's date (start): ${today.toISOString()}`);
    console.log(`Approved today count: ${approvedToday}`);

    // Also check all statuses
    const allStatuses = await User.aggregate([
      {
        $group: {
          _id: '$kycStatus',
          count: { $sum: 1 }
        }
      }
    ]);
    
    console.log(`\n=== ALL KYC STATUSES ===`);
    allStatuses.forEach(status => {
      console.log(`${status._id || 'null/undefined'}: ${status.count}`);
    });

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

checkKycApprovedUser();
