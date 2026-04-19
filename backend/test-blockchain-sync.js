const { ethers } = require('ethers');

const RPC_URL = 'https://polygon-amoy.g.alchemy.com/v2/M6ssyv-dxC2o8zDhfCghZ';
const ACCESS_CONTROL_ADDRESS = '0x4b4948c485c7C3D1C24E7feA8e937909b36288f5';

// AccessControl ABI - just the OrganizationRegistered event
const ACCESS_CONTROL_ABI = [
  'event OrganizationRegistered(uint256 indexed orgId, address indexed owner, string name)'
];

async function testSync() {
  try {
    console.log('Connecting to Polygon Amoy...');
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    
    const currentBlock = await provider.getBlockNumber();
    console.log(`Current block: ${currentBlock}`);
    
    const contract = new ethers.Contract(ACCESS_CONTROL_ADDRESS, ACCESS_CONTROL_ABI, provider);
    
    // Query events from block 0 to current
    console.log(`\nQuerying OrganizationRegistered events from block 0 to ${currentBlock}...`);
    
    const filter = contract.filters.OrganizationRegistered();
    
    // Query in small batches (10 blocks at a time like the backend does)
    const batchSize = 10;
    let totalEvents = 0;
    
    // Query last 1000 blocks (about 30 minutes on Polygon)
    const startBlock = Math.max(0, currentBlock - 1000);
    
    for (let start = startBlock; start <= currentBlock; start += batchSize) {
      const end = Math.min(start + batchSize - 1, currentBlock);
      console.log(`Querying blocks ${start}-${end}...`);
      
      try {
        const events = await contract.queryFilter(filter, start, end);
        if (events.length > 0) {
          console.log(`  Found ${events.length} events!`);
          for (const event of events) {
            console.log(`    - Org ID: ${event.args.orgId}, Owner: ${event.args.owner}, Name: ${event.args.name}`);
            console.log(`      Block: ${event.blockNumber}, Tx: ${event.transactionHash}`);
          }
          totalEvents += events.length;
        }
      } catch (error) {
        console.error(`  Error querying blocks ${start}-${end}:`, error.message);
      }
      
      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    console.log(`\nTotal events found: ${totalEvents}`);
    
  } catch (error) {
    console.error('Error:', error);
  }
}

testSync();
