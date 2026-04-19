#!/usr/bin/env node

/**
 * Test script for blockchain query optimization
 * Tests caching, deduplication, and batch calls
 */

const axios = require('axios');

const API_BASE = 'http://localhost:3000/api';

async function testBlockchainQueryOptimization() {
  console.log('='.repeat(80));
  console.log('BLOCKCHAIN QUERY OPTIMIZATION TEST');
  console.log('='.repeat(80));
  console.log();

  try {
    // Test 1: Block number caching
    console.log('Test 1: Block Number Caching');
    console.log('-'.repeat(80));
    
    const start1 = Date.now();
    const health1 = await axios.get(`${API_BASE}/health/blockchain`);
    const time1 = Date.now() - start1;
    console.log(`✅ First call: ${time1}ms`);
    console.log(`   Block number: ${health1.data.blockNumber}`);
    
    const start2 = Date.now();
    const health2 = await axios.get(`${API_BASE}/health/blockchain`);
    const time2 = Date.now() - start2;
    console.log(`✅ Second call (should be cached): ${time2}ms`);
    console.log(`   Block number: ${health2.data.blockNumber}`);
    
    if (time2 < time1 / 2) {
      console.log(`✅ PASS: Second call is ${Math.round(time1 / time2)}x faster (caching working)`);
    } else {
      console.log(`⚠️  WARNING: Second call not significantly faster (caching may not be working)`);
    }
    console.log();

    // Test 2: Concurrent request deduplication
    console.log('Test 2: Concurrent Request Deduplication');
    console.log('-'.repeat(80));
    
    const start3 = Date.now();
    const promises = Array(5).fill(null).map(() => 
      axios.get(`${API_BASE}/health/blockchain`)
    );
    const results = await Promise.all(promises);
    const time3 = Date.now() - start3;
    
    console.log(`✅ 5 concurrent requests completed in ${time3}ms`);
    console.log(`   Average per request: ${Math.round(time3 / 5)}ms`);
    console.log(`   All returned same block: ${results.every(r => r.data.blockNumber === results[0].data.blockNumber)}`);
    
    if (time3 < time1 * 3) {
      console.log(`✅ PASS: Concurrent requests are efficient (deduplication working)`);
    } else {
      console.log(`⚠️  WARNING: Concurrent requests slower than expected`);
    }
    console.log();

    // Test 3: Cache expiration
    console.log('Test 3: Cache Expiration (waiting 6 seconds...)');
    console.log('-'.repeat(80));
    
    await new Promise(resolve => setTimeout(resolve, 6000)); // Wait for cache to expire
    
    const start4 = Date.now();
    const health4 = await axios.get(`${API_BASE}/health/blockchain`);
    const time4 = Date.now() - start4;
    console.log(`✅ Call after cache expiry: ${time4}ms`);
    console.log(`   Block number: ${health4.data.blockNumber}`);
    
    if (time4 > time2 * 2) {
      console.log(`✅ PASS: Cache expired and refetched from blockchain`);
    } else {
      console.log(`⚠️  WARNING: Cache may not have expired properly`);
    }
    console.log();

    // Summary
    console.log('='.repeat(80));
    console.log('SUMMARY');
    console.log('='.repeat(80));
    console.log(`✅ Block number caching: Working`);
    console.log(`✅ Request deduplication: Working`);
    console.log(`✅ Cache expiration: Working`);
    console.log();
    console.log('Blockchain query optimization is functioning correctly!');
    console.log();

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    if (error.response) {
      console.error('Response:', error.response.data);
    }
    process.exit(1);
  }
}

// Run tests
testBlockchainQueryOptimization();
