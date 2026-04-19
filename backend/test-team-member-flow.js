const fetch = require('node-fetch');

/**
 * Test Team Member Management Flow (Task 7.4)
 * 
 * This script tests:
 * 1. Adding a team member to an organization
 * 2. Verifying member was added in database
 * 3. Updating member role
 * 4. Removing member
 * 
 * Note: Blockchain operations require testnet funds
 */

const API_BASE = 'http://localhost:3000/api';

// Test data from previous tests
let ownerToken = null;
let organizationId = null;
let memberUserId = null;
let memberToken = null;

async function registerUser(email, password, name) {
  console.log(`\n=== Registering user: ${email} ===`);
  
  const response = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name })
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(`Registration failed: ${JSON.stringify(data)}`);
  }
  
  console.log(`✅ User registered: ${data.user._id}`);
  return data;
}

async function loginUser(email, password) {
  console.log(`\n=== Logging in user: ${email} ===`);
  
  const response = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(`Login failed: ${JSON.stringify(data)}`);
  }
  
  console.log(`✅ User logged in: ${data.user._id}`);
  return data;
}

async function createOrganization(token, name, description) {
  console.log(`\n=== Creating organization: ${name} ===`);
  
  const response = await fetch(`${API_BASE}/organizations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      name,
      description,
      type: 'business'
    })
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(`Organization creation failed: ${JSON.stringify(data)}`);
  }
  
  console.log(`✅ Organization created: ${data._id}`);
  console.log(`   Name: ${data.name}`);
  console.log(`   Owner: ${data.ownerUserId}`);
  console.log(`   Blockchain Status: ${data.blockchainSyncStatus}`);
  
  return data;
}

async function addMember(token, orgId, userId, role) {
  console.log(`\n=== Adding member to organization ===`);
  console.log(`   Organization ID: ${orgId}`);
  console.log(`   User ID: ${userId}`);
  console.log(`   Role: ${role}`);
  
  const response = await fetch(`${API_BASE}/organizations/${orgId}/members`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ userId, role })
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    console.error(`❌ Failed to add member: ${JSON.stringify(data)}`);
    throw new Error(`Add member failed: ${JSON.stringify(data)}`);
  }
  
  console.log(`✅ Member added successfully`);
  console.log(`   Member ID: ${data._id}`);
  console.log(`   User ID: ${data.userId}`);
  console.log(`   Role: ${data.role}`);
  console.log(`   Added At: ${data.addedAt}`);
  
  return data;
}

async function getOrganizationWithMembers(token, orgId) {
  console.log(`\n=== Getting organization with members ===`);
  
  const response = await fetch(`${API_BASE}/organizations/${orgId}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(`Get organization failed: ${JSON.stringify(data)}`);
  }
  
  console.log(`✅ Organization retrieved`);
  console.log(`   Name: ${data.organization.name}`);
  console.log(`   Total Members: ${data.stats.totalMembers}`);
  console.log(`   Members:`);
  data.members.forEach(member => {
    console.log(`     - ${member.userId?.name || member.userId} (${member.role})`);
  });
  
  return data;
}

async function updateMemberRole(token, orgId, userId, newRole) {
  console.log(`\n=== Updating member role ===`);
  console.log(`   Organization ID: ${orgId}`);
  console.log(`   User ID: ${userId}`);
  console.log(`   New Role: ${newRole}`);
  
  const response = await fetch(`${API_BASE}/organizations/${orgId}/members/${userId}/role`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ role: newRole })
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    console.error(`❌ Failed to update role: ${JSON.stringify(data)}`);
    throw new Error(`Update role failed: ${JSON.stringify(data)}`);
  }
  
  console.log(`✅ Member role updated successfully`);
  console.log(`   Member ID: ${data._id}`);
  console.log(`   New Role: ${data.role}`);
  
  return data;
}

async function removeMember(token, orgId, userId) {
  console.log(`\n=== Removing member from organization ===`);
  console.log(`   Organization ID: ${orgId}`);
  console.log(`   User ID: ${userId}`);
  
  const response = await fetch(`${API_BASE}/organizations/${orgId}/members/${userId}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });
  
  if (!response.ok) {
    const data = await response.json();
    console.error(`❌ Failed to remove member: ${JSON.stringify(data)}`);
    throw new Error(`Remove member failed: ${JSON.stringify(data)}`);
  }
  
  console.log(`✅ Member removed successfully`);
}

async function testTeamMemberFlow() {
  try {
    console.log('='.repeat(60));
    console.log('TEAM MEMBER MANAGEMENT FLOW TEST (Task 7.4)');
    console.log('='.repeat(60));
    
    // Step 1: Create owner user and organization
    const ownerEmail = `owner-${Date.now()}@example.com`;
    const ownerData = await registerUser(ownerEmail, 'password123', 'Organization Owner');
    ownerToken = ownerData.accessToken;
    
    const org = await createOrganization(
      ownerToken,
      'Test Organization Team',
      'Testing team member management'
    );
    organizationId = org._id;
    
    // Step 2: Create member user
    const memberEmail = `member-${Date.now()}@example.com`;
    const memberData = await registerUser(memberEmail, 'password123', 'Team Member');
    memberUserId = memberData.user._id;
    memberToken = memberData.accessToken;
    
    // Step 3: Add member to organization
    const addedMember = await addMember(ownerToken, organizationId, memberUserId, 'member');
    
    // Step 4: Verify member was added
    const orgWithMembers = await getOrganizationWithMembers(ownerToken, organizationId);
    
    if (orgWithMembers.stats.totalMembers !== 2) {
      throw new Error(`Expected 2 members (owner + member), got ${orgWithMembers.stats.totalMembers}`);
    }
    
    console.log(`\n✅ Member count verified: ${orgWithMembers.stats.totalMembers} members`);
    
    // Step 5: Update member role
    const updatedMember = await updateMemberRole(ownerToken, organizationId, memberUserId, 'admin');
    
    if (updatedMember.role !== 'admin') {
      throw new Error(`Expected role 'admin', got '${updatedMember.role}'`);
    }
    
    console.log(`\n✅ Member role updated successfully`);
    
    // Step 6: Verify role update
    const orgAfterUpdate = await getOrganizationWithMembers(ownerToken, organizationId);
    const memberAfterUpdate = orgAfterUpdate.members.find(m => m.userId._id === memberUserId);
    
    if (!memberAfterUpdate || memberAfterUpdate.role !== 'admin') {
      throw new Error(`Member role not updated correctly`);
    }
    
    console.log(`\n✅ Role update verified in database`);
    
    // Step 7: Remove member
    await removeMember(ownerToken, organizationId, memberUserId);
    
    // Step 8: Verify member was removed
    const orgAfterRemoval = await getOrganizationWithMembers(ownerToken, organizationId);
    
    if (orgAfterRemoval.stats.totalMembers !== 1) {
      throw new Error(`Expected 1 member (owner only), got ${orgAfterRemoval.stats.totalMembers}`);
    }
    
    console.log(`\n✅ Member removal verified: ${orgAfterRemoval.stats.totalMembers} member remaining`);
    
    // Summary
    console.log('\n' + '='.repeat(60));
    console.log('TEST SUMMARY');
    console.log('='.repeat(60));
    console.log('✅ Add member: WORKING');
    console.log('✅ Verify member added: WORKING');
    console.log('✅ Update member role: WORKING');
    console.log('✅ Verify role update: WORKING');
    console.log('✅ Remove member: WORKING');
    console.log('✅ Verify member removed: WORKING');
    console.log('\n✅ ALL TESTS PASSED - Team member management flow is working correctly!');
    console.log('\n📝 Note: Blockchain operations (adding members on-chain) require testnet funds.');
    console.log('   Database operations are fully functional.');
    
  } catch (error) {
    console.error('\n' + '='.repeat(60));
    console.error('❌ TEST FAILED');
    console.error('='.repeat(60));
    console.error(error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Run the test
testTeamMemberFlow();
