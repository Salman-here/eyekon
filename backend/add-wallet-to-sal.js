const mongoose = require('mongoose');
require('dotenv').config();

const userEmail = 'sal@gmail.com';
const walletAddress = '0x0a2622d2f2d5bd7bac5ebe33117de1dc7b70c238'; // From Important.txt

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  
  const user = await User.findOne({ email: userEmail });
  
  if (!user) {
    console.log('User not found:', userEmail);
    process.exit(1);
  }
  
  console.log('User:', user.email);
  console.log('Current wallet:', user.walletAddress || 'NO WALLET');
  console.log('');
  
  if (user.walletAddress === walletAddress) {
    console.log('✅ Wallet already set correctly');
  } else {
    console.log('🔧 Setting wallet address...');
    user.walletAddress = walletAddress.toLowerCase();
    await user.save();
    console.log('✅ Wallet address set to:', walletAddress);
  }
  
  console.log('');
  console.log('⚠️  IMPORTANT: User must LOGOUT and LOGIN again to refresh JWT token!');
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
