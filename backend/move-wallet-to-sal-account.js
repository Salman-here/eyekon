/**
 * Move wallet from old wallet-only account to sal@gmail.com account
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

async function moveWallet() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    const walletAddress = '0x0a2622d2f2d5bd7bac5ebe33117de1dc7b70c238';
    const salUserId = '697a2c5c35873607a81668e1'; // sal@gmail.com
    const oldUserId = '697a2e1035873607a8166b17'; // wallet-only account

    console.log('=== Moving Wallet ===');
    console.log(`Wallet: ${walletAddress}`);
    console.log(`From: ${oldUserId} (wallet-only account)`);
    console.log(`To: ${salUserId} (sal@gmail.com)\n`);

    // Get both users
    const salUser = await usersCollection.findOne({ _id: new mongoose.Types.ObjectId(salUserId) });
    const oldUser = await usersCollection.findOne({ _id: new mongoose.Types.ObjectId(oldUserId) });

    if (!salUser) {
      console.log('❌ sal@gmail.com user not found');
      return;
    }

    if (!oldUser) {
      console.log('❌ Old wallet user not found');
      return;
    }

    console.log(`sal@gmail.com: ${salUser.email}`);
    console.log(`Old user: ${oldUser.email}\n`);

    // Remove wallet from old user
    console.log('Removing wallet from old user...');
    await usersCollection.updateOne(
      { _id: new mongoose.Types.ObjectId(oldUserId) },
      { 
        $pull: { 
          walletAddresses: { 
            address: walletAddress.toLowerCase() 
          } 
        }
      }
    );
    console.log('✓ Wallet removed from old user\n');

    // Check if wallet already exists in sal's account
    const walletExists = salUser.walletAddresses && Array.isArray(salUser.walletAddresses) && salUser.walletAddresses.some(
      w => w && w.address && w.address.toLowerCase() === walletAddress.toLowerCase()
    );

    if (walletExists) {
      console.log('✓ Wallet already linked to sal@gmail.com');
    } else {
      // Add wallet to sal's account
      console.log('Adding wallet to sal@gmail.com...');
      await usersCollection.updateOne(
        { _id: new mongoose.Types.ObjectId(salUserId) },
        { 
          $push: { 
            walletAddresses: {
              address: walletAddress.toLowerCase(),
              isPrimary: !salUser.walletAddresses || salUser.walletAddresses.length === 0,
              addedAt: new Date()
            }
          }
        }
      );
      console.log('✓ Wallet added to sal@gmail.com\n');
    }

    // Verify
    const updatedSalUser = await usersCollection.findOne({ _id: new mongoose.Types.ObjectId(salUserId) });
    const updatedOldUser = await usersCollection.findOne({ _id: new mongoose.Types.ObjectId(oldUserId) });

    console.log('=== Verification ===');
    console.log(`sal@gmail.com wallets: ${updatedSalUser.walletAddresses?.length || 0}`);
    if (updatedSalUser.walletAddresses) {
      updatedSalUser.walletAddresses.forEach(w => {
        console.log(`  - ${w.address} (primary: ${w.isPrimary})`);
      });
    }
    console.log(`\nOld user wallets: ${updatedOldUser.walletAddresses?.length || 0}`);
    if (updatedOldUser.walletAddresses) {
      updatedOldUser.walletAddresses.forEach(w => {
        console.log(`  - ${w.address} (primary: ${w.isPrimary})`);
      });
    }

    console.log('\n✓ Wallet successfully moved!');

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

moveWallet();
