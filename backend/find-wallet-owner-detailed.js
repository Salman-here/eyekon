const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  
  const targetWallet = '0xe6dfcdfec1c431d77c046d3d2a3cedce27407541';
  
  console.log('Looking for wallet:', targetWallet);
  
  const user = await User.findOne({
    'walletAddresses.address': { $regex: new RegExp(targetWallet, 'i') }
  }).lean();
  
  if (user) {
    console.log('\nUser found:');
    console.log('Email:', user.email);
    console.log('Name:', user.name);
    console.log('User ID:', user._id);
    console.log('Wallets:', user.walletAddresses);
  } else {
    console.log('\nNo user found with this wallet');
  }
  
  await mongoose.disconnect();
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
