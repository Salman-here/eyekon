require('dotenv').config();
const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  email: String,
  walletAddresses: [{
    address: String,
    isPrimary: Boolean,
    addedAt: Date,
  }],
}, { timestamps: true });

const CredentialSchema = new mongoose.Schema({
  recipientAddress: String,
  recipientUserId: mongoose.Schema.Types.ObjectId,
  credentialTypeId: mongoose.Schema.Types.ObjectId,
  issuerOrganizationId: mongoose.Schema.Types.ObjectId,
  status: String,
}, { timestamps: true });

async function backfillRecipientUsers() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    const User = mongoose.model('User', UserSchema);
    const Credential = mongoose.model('Credential', CredentialSchema);

    // Find all credentials without recipientUserId
    const credentialsWithoutUser = await Credential.find({
      recipientUserId: { $exists: false }
    });

    console.log(`\n📊 Found ${credentialsWithoutUser.length} credentials without recipientUserId`);

    let updated = 0;
    let notFound = 0;

    for (const credential of credentialsWithoutUser) {
      // Find user by wallet address
      const user = await User.findOne({
        'walletAddresses.address': credential.recipientAddress.toLowerCase()
      });

      if (user) {
        await Credential.updateOne(
          { _id: credential._id },
          { $set: { recipientUserId: user._id } }
        );
        updated++;
        console.log(`✅ Linked credential ${credential._id} to user ${user.email}`);
      } else {
        notFound++;
        console.log(`⚠️  No user found for wallet ${credential.recipientAddress}`);
      }
    }

    console.log(`\n📈 Summary:`);
    console.log(`   Total credentials processed: ${credentialsWithoutUser.length}`);
    console.log(`   ✅ Updated with recipientUserId: ${updated}`);
    console.log(`   ⚠️  No matching user found: ${notFound}`);

    // Show sample of updated credentials
    console.log(`\n📋 Sample of updated credentials:`);
    const samples = await Credential.find({ recipientUserId: { $exists: true } })
      .limit(5)
      .populate('recipientUserId', 'email')
      .exec();

    for (const sample of samples) {
      console.log(`   Credential ${sample._id}:`);
      console.log(`     Recipient Address: ${sample.recipientAddress}`);
      console.log(`     Recipient User: ${sample.recipientUserId?.email || 'N/A'}`);
      console.log(`     Status: ${sample.status}`);
    }

    await mongoose.disconnect();
    console.log('\n✅ Migration complete');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

backfillRecipientUsers();
