/**
 * Test Timeline Creation
 * 
 * This script tests the timeline creation endpoint to ensure it's working correctly.
 * 
 * Prerequisites:
 * 1. Backend must be running
 * 2. You must have a valid JWT token
 * 3. You must have an organization ID where you're an owner/admin
 * 
 * Usage:
 * 1. Get your JWT token from browser (localStorage.getItem('token'))
 * 2. Get your organization ID from the UI
 * 3. Run: JWT_TOKEN="your-token" ORG_ID="your-org-id" node test-timeline-creation.js
 */

const https = require('https');
const http = require('http');

const API_URL = process.env.API_URL || 'http://localhost:3000';
const JWT_TOKEN = process.env.JWT_TOKEN;
const ORG_ID = process.env.ORG_ID;

if (!JWT_TOKEN) {
  console.error('❌ JWT_TOKEN environment variable is required');
  console.log('\nHow to get your token:');
  console.log('1. Open browser DevTools (F12)');
  console.log('2. Go to Console tab');
  console.log('3. Type: localStorage.getItem("token")');
  console.log('4. Copy the token value');
  console.log('\nThen run:');
  console.log('JWT_TOKEN="your-token" ORG_ID="your-org-id" node test-timeline-creation.js');
  process.exit(1);
}

if (!ORG_ID) {
  console.error('❌ ORG_ID environment variable is required');
  console.log('\nHow to get your organization ID:');
  console.log('1. Go to your organization page in the UI');
  console.log('2. Check the URL or inspect the organization data');
  console.log('\nThen run:');
  console.log('JWT_TOKEN="your-token" ORG_ID="your-org-id" node test-timeline-creation.js');
  process.exit(1);
}

const timelineData = {
  name: 'Test Timeline ' + Date.now(),
  description: 'This is a test timeline created by the test script',
  organizationId: ORG_ID,
  totalChapters: 10,
  holderDiscount: 5,
};

console.log('🧪 Testing Timeline Creation\n');
console.log('API URL:', API_URL);
console.log('Organization ID:', ORG_ID);
console.log('Timeline Data:', JSON.stringify(timelineData, null, 2));
console.log('\n---\n');

const url = new URL('/api/timelines', API_URL);
const isHttps = url.protocol === 'https:';
const client = isHttps ? https : http;

const postData = JSON.stringify(timelineData);

const options = {
  hostname: url.hostname,
  port: url.port || (isHttps ? 443 : 80),
  path: url.pathname,
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(postData),
    'Authorization': `Bearer ${JWT_TOKEN}`,
  },
};

const req = client.request(options, (res) => {
  let data = '';

  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    console.log('Status Code:', res.statusCode);
    console.log('Headers:', JSON.stringify(res.headers, null, 2));
    console.log('\n---\n');

    try {
      const response = JSON.parse(data);
      console.log('Response:', JSON.stringify(response, null, 2));

      if (res.statusCode === 201) {
        console.log('\n✅ SUCCESS! Timeline created successfully!');
        console.log('\nTimeline Details:');
        console.log('- ID:', response._id);
        console.log('- Name:', response.name);
        console.log('- Organization:', response.organizationId);
        console.log('- Total Chapters:', response.totalChapters);
        console.log('- Holder Discount:', response.holderDiscount + '%');
        console.log('- Created At:', response.createdAt);
      } else {
        console.log('\n❌ FAILED! Timeline creation failed.');
        console.log('\nError Details:');
        console.log('- Status:', res.statusCode);
        console.log('- Message:', response.message || 'Unknown error');
        
        if (response.message && Array.isArray(response.message)) {
          console.log('\nValidation Errors:');
          response.message.forEach(err => console.log('  -', err));
        }
      }
    } catch (error) {
      console.log('Raw Response:', data);
      console.log('\n❌ Failed to parse response:', error.message);
    }
  });
});

req.on('error', (error) => {
  console.error('❌ Request failed:', error.message);
  console.log('\nTroubleshooting:');
  console.log('1. Make sure the backend is running');
  console.log('2. Check if the API URL is correct:', API_URL);
  console.log('3. Verify your JWT token is valid');
  console.log('4. Ensure you have permission to create timelines in this organization');
});

req.write(postData);
req.end();
