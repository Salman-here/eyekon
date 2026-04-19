const mongoose = require('mongoose');
require('dotenv').config({ path: __dirname + '/.env' });

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const orgs = await mongoose.connection.db.collection('organizations').find({ isDeleted: false }).toArray();
  console.log('Total organizations:', orgs.length);
  console.log('Public organizations:', orgs.filter(o => o.isPublic).length);
  console.log('Private organizations:', orgs.filter(o => !o.isPublic).length);
  orgs.forEach(o => console.log('  -', o.name, '| isPublic:', o.isPublic));
  process.exit(0);
});
