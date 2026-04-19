const { ethers } = require('ethers');

// Test wallets
const WALLET_1_PRIVATE_KEY = '0xb1106dbe0abb1d64a405da6e49c284df076fe211607e4caad5ab14cf4c703694';
const WALLET_2_PRIVATE_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'; // Different wallet

async function testSignatureVerification() {
  try {
    console.log('==========================================');
    console.log('Task 9.5: Signature Verification Test');
    console.log('==========================================\n');

    let testsPassedCount = 0;
    let testsFailedCount = 0;

    // Create test wallets
    const wallet1 = new ethers.Wallet(WALLET_1_PRIVATE_KEY);
    const wallet2 = new ethers.Wallet(WALLET_2_PRIVATE_KEY);

    console.log(`Test Wallet 1: ${wallet1.address}`);
    console.log(`Test Wallet 2: ${wallet2.address}\n`);

    // Test 1: Valid signature verification
    console.log('==========================================');
    console.log('Test 1: Valid Signature Verification');
    console.log('==========================================\n');

    try {
      const message = 'Sign this message to authenticate with EYEKON';
      console.log(`Message: "${message}"`);
      
      // Sign message with wallet 1
      const signature = await wallet1.signMessage(message);
      console.log(`Signature: ${signature.substring(0, 20)}...${signature.substring(signature.length - 10)}`);
      
      // Verify signature
      const recoveredAddress = ethers.verifyMessage(message, signature);
      console.log(`Recovered Address: ${recoveredAddress}`);
      console.log(`Expected Address: ${wallet1.address}`);
      
      const isValid = recoveredAddress.toLowerCase() === wallet1.address.toLowerCase();
      
      if (isValid) {
        console.log('\n✓ PASS: Valid signature verified correctly');
        testsPassedCount++;
      } else {
        console.log('\n✗ FAIL: Valid signature verification failed');
        testsFailedCount++;
      }
    } catch (error) {
      console.log(`✗ FAIL: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Test 2: Invalid signature detection
    console.log('==========================================');
    console.log('Test 2: Invalid Signature Detection');
    console.log('==========================================\n');

    try {
      const message = 'Test message';
      const invalidSignature = '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef12';
      
      console.log(`Message: "${message}"`);
      console.log(`Invalid Signature: ${invalidSignature.substring(0, 20)}...`);
      
      try {
        const recoveredAddress = ethers.verifyMessage(message, invalidSignature);
        console.log(`✗ FAIL: Should have thrown error for invalid signature`);
        console.log(`  Recovered: ${recoveredAddress}`);
        testsFailedCount++;
      } catch (error) {
        if (error.message.includes('invalid signature') || 
            error.message.includes('signature') ||
            error.code === 'INVALID_ARGUMENT') {
          console.log('✓ PASS: Invalid signature properly rejected');
          console.log(`✓ Error: ${error.message.substring(0, 80)}...`);
          testsPassedCount++;
        } else {
          throw error;
        }
      }
    } catch (error) {
      console.log(`✗ FAIL: Unexpected error: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Test 3: Wrong signer detection
    console.log('==========================================');
    console.log('Test 3: Wrong Signer Detection');
    console.log('==========================================\n');

    try {
      const message = 'Authenticate with EYEKON';
      
      // Sign with wallet 1
      const signature = await wallet1.signMessage(message);
      
      // Try to verify with wallet 2's address
      const recoveredAddress = ethers.verifyMessage(message, signature);
      
      console.log(`Message: "${message}"`);
      console.log(`Signed by: ${wallet1.address}`);
      console.log(`Claimed by: ${wallet2.address}`);
      console.log(`Recovered: ${recoveredAddress}`);
      
      const isValid = recoveredAddress.toLowerCase() === wallet2.address.toLowerCase();
      
      if (!isValid) {
        console.log('\n✓ PASS: Wrong signer properly detected');
        console.log('✓ Signature does not match claimed address');
        testsPassedCount++;
      } else {
        console.log('\n✗ FAIL: Wrong signer not detected');
        testsFailedCount++;
      }
    } catch (error) {
      console.log(`✗ FAIL: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Test 4: Message tampering detection
    console.log('==========================================');
    console.log('Test 4: Message Tampering Detection');
    console.log('==========================================\n');

    try {
      const originalMessage = 'Sign this message to authenticate';
      const tamperedMessage = 'Sign this message to authenticate!'; // Added exclamation
      
      // Sign original message
      const signature = await wallet1.signMessage(originalMessage);
      
      // Try to verify with tampered message
      const recoveredAddress = ethers.verifyMessage(tamperedMessage, signature);
      
      console.log(`Original Message: "${originalMessage}"`);
      console.log(`Tampered Message: "${tamperedMessage}"`);
      console.log(`Signer: ${wallet1.address}`);
      console.log(`Recovered: ${recoveredAddress}`);
      
      const isValid = recoveredAddress.toLowerCase() === wallet1.address.toLowerCase();
      
      if (!isValid) {
        console.log('\n✓ PASS: Message tampering detected');
        console.log('✓ Signature does not match tampered message');
        testsPassedCount++;
      } else {
        console.log('\n✗ FAIL: Message tampering not detected');
        testsFailedCount++;
      }
    } catch (error) {
      console.log(`✗ FAIL: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Test 5: Case-insensitive address comparison
    console.log('==========================================');
    console.log('Test 5: Case-Insensitive Address Comparison');
    console.log('==========================================\n');

    try {
      const message = 'Test case sensitivity';
      const signature = await wallet1.signMessage(message);
      const recoveredAddress = ethers.verifyMessage(message, signature);
      
      // Test with different case variations
      const lowerCase = wallet1.address.toLowerCase();
      const upperCase = wallet1.address.toUpperCase();
      const mixedCase = wallet1.address;
      
      console.log(`Recovered: ${recoveredAddress}`);
      console.log(`Lower Case: ${lowerCase}`);
      console.log(`Upper Case: ${upperCase}`);
      console.log(`Mixed Case: ${mixedCase}`);
      
      const matchLower = recoveredAddress.toLowerCase() === lowerCase;
      const matchUpper = recoveredAddress.toLowerCase() === upperCase.toLowerCase();
      const matchMixed = recoveredAddress.toLowerCase() === mixedCase.toLowerCase();
      
      if (matchLower && matchUpper && matchMixed) {
        console.log('\n✓ PASS: Case-insensitive comparison works');
        console.log('✓ All case variations match correctly');
        testsPassedCount++;
      } else {
        console.log('\n✗ FAIL: Case-insensitive comparison failed');
        testsFailedCount++;
      }
    } catch (error) {
      console.log(`✗ FAIL: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Test 6: Nonce-based message verification
    console.log('==========================================');
    console.log('Test 6: Nonce-Based Message Verification');
    console.log('==========================================\n');

    try {
      const nonce = Math.random().toString(36).substring(7);
      const timestamp = Date.now();
      const message = `Sign this message to authenticate with EYEKON\n\nNonce: ${nonce}\nTimestamp: ${timestamp}`;
      
      console.log(`Message with nonce:\n${message}\n`);
      
      const signature = await wallet1.signMessage(message);
      const recoveredAddress = ethers.verifyMessage(message, signature);
      
      const isValid = recoveredAddress.toLowerCase() === wallet1.address.toLowerCase();
      
      if (isValid) {
        console.log('✓ PASS: Nonce-based message verified correctly');
        console.log('✓ Signature includes nonce and timestamp');
        testsPassedCount++;
      } else {
        console.log('✗ FAIL: Nonce-based message verification failed');
        testsFailedCount++;
      }
    } catch (error) {
      console.log(`✗ FAIL: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Test 7: Verify Web3Service implementation
    console.log('==========================================');
    console.log('Test 7: Verify Web3Service Implementation');
    console.log('==========================================\n');

    try {
      const fs = require('fs');
      const web3ServicePath = './src/web3/web3.service.ts';
      
      if (fs.existsSync(web3ServicePath)) {
        const content = fs.readFileSync(web3ServicePath, 'utf8');
        
        const hasVerifySignatureMethod = content.includes('async verifySignature(');
        const hasVerifyMessageCall = content.includes('ethers.verifyMessage');
        const hasCaseInsensitive = content.includes('.toLowerCase()');
        const hasErrorHandling = content.includes('catch') && content.includes('return false');
        
        console.log(`✓ verifySignature() method exists: ${hasVerifySignatureMethod}`);
        console.log(`✓ ethers.verifyMessage() used: ${hasVerifyMessageCall}`);
        console.log(`✓ Case-insensitive comparison: ${hasCaseInsensitive}`);
        console.log(`✓ Error handling implemented: ${hasErrorHandling}`);
        
        if (hasVerifySignatureMethod && hasVerifyMessageCall && hasCaseInsensitive && hasErrorHandling) {
          console.log('\n✓ PASS: Web3Service implementation is complete');
          testsPassedCount++;
        } else {
          console.log('\n✗ FAIL: Web3Service implementation is incomplete');
          testsFailedCount++;
        }
      } else {
        console.log('⚠ Web3Service file not found');
        testsFailedCount++;
      }
    } catch (error) {
      console.log(`✗ FAIL: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Test 8: Verify AuthService implementation
    console.log('==========================================');
    console.log('Test 8: Verify AuthService Implementation');
    console.log('==========================================\n');

    try {
      const fs = require('fs');
      const authServicePath = './src/auth/auth.service.ts';
      
      if (fs.existsSync(authServicePath)) {
        const content = fs.readFileSync(authServicePath, 'utf8');
        
        const hasVerifyWalletSignature = content.includes('verifyWalletSignature');
        const hasVerifyMessageCall = content.includes('ethers.verifyMessage');
        const hasCaseInsensitive = content.includes('.toLowerCase()');
        const hasLogging = content.includes('Signature verification');
        const hasErrorHandling = content.includes('catch') && content.includes('return false');
        
        console.log(`✓ verifyWalletSignature() method exists: ${hasVerifyWalletSignature}`);
        console.log(`✓ ethers.verifyMessage() used: ${hasVerifyMessageCall}`);
        console.log(`✓ Case-insensitive comparison: ${hasCaseInsensitive}`);
        console.log(`✓ Logging implemented: ${hasLogging}`);
        console.log(`✓ Error handling implemented: ${hasErrorHandling}`);
        
        if (hasVerifyWalletSignature && hasVerifyMessageCall && hasCaseInsensitive && hasLogging && hasErrorHandling) {
          console.log('\n✓ PASS: AuthService implementation is complete');
          testsPassedCount++;
        } else {
          console.log('\n✗ FAIL: AuthService implementation is incomplete');
          testsFailedCount++;
        }
      } else {
        console.log('⚠ AuthService file not found');
        testsFailedCount++;
      }
    } catch (error) {
      console.log(`✗ FAIL: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Test 9: Signature format validation
    console.log('==========================================');
    console.log('Test 9: Signature Format Validation');
    console.log('==========================================\n');

    try {
      const message = 'Test message';
      const signature = await wallet1.signMessage(message);
      
      console.log(`Signature: ${signature}`);
      console.log(`Length: ${signature.length} characters`);
      console.log(`Starts with 0x: ${signature.startsWith('0x')}`);
      console.log(`Hex format: ${/^0x[0-9a-fA-F]+$/.test(signature)}`);
      
      // Signature should be 132 characters (0x + 130 hex chars)
      const isValidFormat = signature.startsWith('0x') && 
                           signature.length === 132 && 
                           /^0x[0-9a-fA-F]+$/.test(signature);
      
      if (isValidFormat) {
        console.log('\n✓ PASS: Signature format is valid');
        console.log('✓ Correct length (132 chars)');
        console.log('✓ Proper hex format');
        testsPassedCount++;
      } else {
        console.log('\n✗ FAIL: Signature format is invalid');
        testsFailedCount++;
      }
    } catch (error) {
      console.log(`✗ FAIL: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Test 10: Multiple signatures from same wallet
    console.log('==========================================');
    console.log('Test 10: Multiple Signatures from Same Wallet');
    console.log('==========================================\n');

    try {
      const message1 = 'First message';
      const message2 = 'Second message';
      
      const signature1 = await wallet1.signMessage(message1);
      const signature2 = await wallet1.signMessage(message2);
      
      console.log(`Message 1: "${message1}"`);
      console.log(`Signature 1: ${signature1.substring(0, 20)}...`);
      console.log(`Message 2: "${message2}"`);
      console.log(`Signature 2: ${signature2.substring(0, 20)}...`);
      
      // Verify both signatures
      const recovered1 = ethers.verifyMessage(message1, signature1);
      const recovered2 = ethers.verifyMessage(message2, signature2);
      
      const valid1 = recovered1.toLowerCase() === wallet1.address.toLowerCase();
      const valid2 = recovered2.toLowerCase() === wallet1.address.toLowerCase();
      const differentSignatures = signature1 !== signature2;
      
      console.log(`\nSignature 1 valid: ${valid1}`);
      console.log(`Signature 2 valid: ${valid2}`);
      console.log(`Signatures different: ${differentSignatures}`);
      
      if (valid1 && valid2 && differentSignatures) {
        console.log('\n✓ PASS: Multiple signatures verified correctly');
        console.log('✓ Each message produces unique signature');
        testsPassedCount++;
      } else {
        console.log('\n✗ FAIL: Multiple signature verification failed');
        testsFailedCount++;
      }
    } catch (error) {
      console.log(`✗ FAIL: ${error.message}`);
      testsFailedCount++;
    }

    console.log('');

    // Summary
    console.log('==========================================');
    console.log('Test Summary');
    console.log('==========================================\n');

    const totalTests = testsPassedCount + testsFailedCount;
    const successRate = ((testsPassedCount / totalTests) * 100).toFixed(1);

    console.log(`Tests Passed: ${testsPassedCount}/${totalTests}`);
    console.log(`Tests Failed: ${testsFailedCount}/${totalTests}`);
    console.log(`Success Rate: ${successRate}%\n`);

    if (testsFailedCount === 0) {
      console.log('✅ All tests passed!\n');
      console.log('Signature Verification:');
      console.log('✓ Valid signatures verified correctly');
      console.log('✓ Invalid signatures rejected');
      console.log('✓ Wrong signer detected');
      console.log('✓ Message tampering detected');
      console.log('✓ Case-insensitive comparison works');
      console.log('✓ Nonce-based messages supported');
      console.log('✓ Web3Service implementation verified');
      console.log('✓ AuthService implementation verified');
      console.log('✓ Signature format validated');
      console.log('✓ Multiple signatures handled correctly\n');
      
      console.log('Task 9.5 Status: ✅ COMPLETE\n');
      process.exit(0);
    } else {
      console.log('✗ Some tests failed\n');
      process.exit(1);
    }

  } catch (error) {
    console.error('\n✗ ERROR:', error.message);
    console.error(error);
    process.exit(1);
  }
}

testSignatureVerification();
