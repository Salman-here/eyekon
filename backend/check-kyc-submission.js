const mongoose = require('mongoose');
require('dotenv').config();

async function checkKycSubmission() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const User = mongoose.model('User', new mongoose.Schema({}, { strict: false }));
    
    // Find users with pending_review status
    const users = await User.find({ kycStatus: 'pending_review' }).lean();
    
    console.log('\n=== KYC Submissions ===');
    console.log(`Found ${users.length} pending submissions\n`);
    
    users.forEach((user, index) => {
      console.log(`\n--- Submission ${index + 1} ---`);
      console.log('Email:', user.email);
      console.log('Name:', user.name);
      console.log('KYC Status:', user.kycStatus);
      console.log('Submitted At:', user.kycSubmittedAt);
      console.log('KYC Data:', JSON.stringify(user.kycData, null, 2));
    });

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkKycSubmission();
