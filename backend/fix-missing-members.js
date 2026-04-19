const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  const OrganizationMember = mongoose.model('OrganizationMember', new mongoose.Schema({}, { strict: false, collection: 'organizationmembers' }));
  
  // Find all organizations
  const orgs = await Organization.find().lean();
  
  console.log(`Found ${orgs.length} organizations`);
  
  let fixed = 0;
  
  for (const org of orgs) {
    // Check if owner is a member
    const ownerMember = await OrganizationMember.findOne({
      organizationId: org._id,
      userId: org.ownerUserId,
    }).lean();
    
    if (!ownerMember) {
      console.log(`\nFixing organization: ${org.name} (${org._id})`);
      console.log(`  Owner: ${org.ownerUserId}`);
      
      // Add owner as member
      await OrganizationMember.create({
        organizationId: org._id,
        userId: org.ownerUserId,
        role: 'owner',
        addedBy: org.ownerUserId,
        createdAt: org.createdAt,
        updatedAt: org.updatedAt,
      });
      
      console.log(`  ✓ Added owner as member`);
      fixed++;
    }
  }
  
  console.log(`\n✓ Fixed ${fixed} organizations`);
  
  await mongoose.disconnect();
  process.exit(0);
}).catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
