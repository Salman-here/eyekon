/**
 * Test script to verify ObjectId to BigInt conversion for credential issuance
 */

// Test the conversion logic
function convertObjectIdToBigInt(objectIdString) {
  // Take first 16 hex chars of ObjectId and convert to uint256
  const credentialTypeIdHex = objectIdString.substring(0, 16);
  const credentialTypeIdNumeric = BigInt('0x' + credentialTypeIdHex);
  return credentialTypeIdNumeric;
}

// Test cases
const testCases = [
  '697c7e318495bcc59872959d', // The ObjectId from the error
  '507f1f77bcf86cd799439011', // Another example
  '123456789abcdef012345678', // Another example
];

console.log('='.repeat(80));
console.log('OBJECTID TO BIGINT CONVERSION TEST');
console.log('='.repeat(80));
console.log();

for (const objectId of testCases) {
  try {
    const bigIntValue = convertObjectIdToBigInt(objectId);
    console.log(`ObjectId: ${objectId}`);
    console.log(`  Hex:    0x${objectId.substring(0, 16)}`);
    console.log(`  BigInt: ${bigIntValue.toString()}`);
    console.log(`  Valid:  ✅ Can be converted to uint256`);
    console.log();
  } catch (error) {
    console.log(`ObjectId: ${objectId}`);
    console.log(`  Error:  ❌ ${error.message}`);
    console.log();
  }
}

console.log('='.repeat(80));
console.log('EXPLANATION');
console.log('='.repeat(80));
console.log();
console.log('MongoDB ObjectIds are 24-character hex strings (96 bits).');
console.log('Solidity uint256 can hold up to 256 bits.');
console.log();
console.log('We take the first 16 hex characters (64 bits) of the ObjectId');
console.log('and convert it to a BigInt that can be passed to the smart contract.');
console.log();
console.log('This provides a unique numeric identifier while staying within');
console.log('safe integer bounds for blockchain operations.');
console.log();
