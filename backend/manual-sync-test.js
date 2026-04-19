const { ethers } = require('ethers');

const RPC_URL = 'https://polygon-amoy.g.alchemy.com/v2/M6ssyv-dxC2o8zDhfCghZ';
const ACCESS_CONTROL_ADDRESS = '0x4b4948c485c7C3D1C24E7feA8e937909b36288f5';

// AccessControl ABI
const ACCESS_CONTROL_ABI = [
  'event OrganizationRegistered(uint256 indexed orgId, address indexed owner, string name)'
];

async function manualSync() {
  try {
    console.log('Testing manual blockchain sync...\n');
    
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    console.log(`Current block: ${currentBlock}`);
    
    const contract = new ethers.Contract(ACCESS_CONTROL_ADDRESS, ACCESS_CONTROL_ABI, provider);
    
    // Scan last 50,000 blocks
    const startBlock = currentBlock - 50000;
    const endBlock = currentBlock;
    
    console.log(`\nScanning blocks ${startBlock} to ${endBlock} (50,000 blocks)...`);
    console.log('This will take about 5 minutes...\n');
    
    const batchSize = 1000; // Larger batches for faster scanning
    let totalEvents = 0;
    let batchesProcessed = 0;
    
    for (let start = startBlock; start <= endBlock; start += batchSize) {
      const end = Math.min(start + batchSize - 1, endBlock);
      
      try {
        const filter = contract.filters.OrganizationRegistered();
        const events = await contract.queryFilter(filter, start, end);
        
        if (events.length > 0) {
          console.log(`\n✅ FOUND ${events.length} EVENTS in blocks ${start}-${end}!`);
          for (const event of events) {
            console.log(`  - Org ID: ${event.args.orgId}`);
            console.log(`    Owner: ${event.args.owner}`);
            console.log(`    Name: ${event.args.name}`);
            console.log(`    Block: ${event.blockNumber}`);
            console.log(`    Tx: ${event.transactionHash}`);
          }
          totalEvents += events.length;
        }
        
        batchesProcessed++;
        if (batchesProcessed % 10 === 0) {
          const progress = ((start - startBlock) / (endBlock - startBlock) * 100).toFixed(1);
          console.log(`Progress: ${progress}% (${batchesProcessed} batches, ${totalEvents} events found)`);
        }
        
        // Small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 50));
      } catch (error) {
        console.error(`Error scanning blocks ${start}-${end}:`, error.message);
      }
    }
    
    console.log(`\n=== SCAN COMPLETE ===`);
    console.log(`Total events found: ${totalEvents}`);
    console.log(`Blocks scanned: ${endBlock - startBlock + 1}`);
    
  } catch (error) {
    console.error('Error:', error);
  }
}

manualSync();
