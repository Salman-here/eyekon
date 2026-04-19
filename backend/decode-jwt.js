// Decode JWT token to see the payload
const jwt = require('jsonwebtoken');

const token = process.argv[2];

if (!token) {
  console.error('Usage: node decode-jwt.js <token>');
  process.exit(1);
}

try {
  // Decode without verification (just to see the payload)
  const decoded = jwt.decode(token);
  console.log('JWT Payload:');
  console.log(JSON.stringify(decoded, null, 2));
} catch (error) {
  console.error('Failed to decode token:', error.message);
  process.exit(1);
}
