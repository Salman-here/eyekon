const mongoose = require('mongoose');
require('dotenv').config();

const API_URL = process.env.BACKEND_URL || 'http://localhost:3000/api';

async function testKYCFlow() {
  console.log('\n=== TESTING KYC FLOW ===\n');
  
  try {
    // 1. Test KYC submission endpoint
    console.log('1. Testing KYC submission endpoint...');
    const kycResponse = await fetch(`${API_URL}/verification/kyc/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Test User',
        dateOfBirth: '1990-01-01',
        country: 'United States',
        address: '123 Test St, Test City, TS 12345',
        idType: 'passport',
        idFrontImage: 'https://example.com/id-front.jpg',
        selfieImage: 'https://example.com/selfie.jpg',
      }),
    });
    
    console.log('KYC Submit Status:', kycResponse.status);
    if (!kycResponse.ok) {
      const error = await kycResponse.text();
      console.log('KYC Submit Error:', error);
    } else {
      const data = await kycResponse.json();
      console.log('KYC Submit Success:', data);
    }
    
    // 2. Test KYC upload endpoint
    console.log('\n2. Testing KYC upload endpoint...');
    const uploadResponse = await fetch(`${API_URL}/verification/kyc/upload/id_front`, {
      method: 'POST',
    });
    
    console.log('KYC Upload Status:', uploadResponse.status);
    if (!uploadResponse.ok) {
      const error = await uploadResponse.text();
      console.log('KYC Upload Error:', error);
    }
    
  } catch (error) {
    console.error('KYC Flow Error:', error.message);
  }
}

async function testKYBFlow() {
  console.log('\n=== TESTING KYB FLOW ===\n');
  
  try {
    // 1. Test KYB submission endpoint
    console.log('1. Testing KYB submission endpoint...');
    const kybResponse = await fetch(`${API_URL}/organizations/test-org-id/kyb`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        businessInfo: {
          legalName: 'Test Business Inc',
          registrationNumber: '123456789',
          taxId: 'TAX123',
          businessAddress: '456 Business Ave, Business City, BC 67890',
          country: 'United States',
          phoneNumber: '+1234567890',
          website: 'https://testbusiness.com',
        },
        businessType: 'corporation',
        registrationDocumentUrl: 'https://example.com/registration.pdf',
        proofOfAddressUrl: 'https://example.com/address-proof.pdf',
        authorizedRepresentative: {
          fullName: 'John Doe',
          position: 'CEO',
          email: 'john@testbusiness.com',
          phoneNumber: '+1234567890',
        },
      }),
    });
    
    console.log('KYB Submit Status:', kybResponse.status);
    if (!kybResponse.ok) {
      const error = await kybResponse.text();
      console.log('KYB Submit Error:', error);
    } else {
      const data = await kybResponse.json();
      console.log('KYB Submit Success:', data);
    }
    
    // 2. Test KYB upload endpoint
    console.log('\n2. Testing KYB upload endpoint...');
    const uploadResponse = await fetch(`${API_URL}/organizations/test-org-id/kyb/upload/registration`, {
      method: 'POST',
    });
    
    console.log('KYB Upload Status:', uploadResponse.status);
    if (!uploadResponse.ok) {
      const error = await uploadResponse.text();
      console.log('KYB Upload Error:', error);
    }
    
    // 3. Test KYB status endpoint
    console.log('\n3. Testing KYB status endpoint...');
    const statusResponse = await fetch(`${API_URL}/organizations/test-org-id/kyb-status`);
    
    console.log('KYB Status Check:', statusResponse.status);
    if (!statusResponse.ok) {
      const error = await statusResponse.text();
      console.log('KYB Status Error:', error);
    } else {
      const data = await statusResponse.json();
      console.log('KYB Status:', data);
    }
    
  } catch (error) {
    console.error('KYB Flow Error:', error.message);
  }
}

async function checkBackendEndpoints() {
  console.log('\n=== CHECKING BACKEND ENDPOINTS ===\n');
  
  const endpoints = [
    { method: 'POST', path: '/verification/kyc/submit', description: 'KYC Submission' },
    { method: 'POST', path: '/verification/kyc/upload/id_front', description: 'KYC Upload ID Front' },
    { method: 'POST', path: '/verification/kyc/upload/id_back', description: 'KYC Upload ID Back' },
    { method: 'POST', path: '/verification/kyc/upload/selfie', description: 'KYC Upload Selfie' },
    { method: 'POST', path: '/organizations/:id/kyb', description: 'KYB Submission' },
    { method: 'POST', path: '/organizations/:id/kyb/upload/registration', description: 'KYB Upload Registration' },
    { method: 'POST', path: '/organizations/:id/kyb/upload/address', description: 'KYB Upload Address' },
    { method: 'POST', path: '/organizations/:id/kyb/upload/tax', description: 'KYB Upload Tax' },
    { method: 'POST', path: '/organizations/:id/kyb/upload/representative_id', description: 'KYB Upload Rep ID' },
    { method: 'GET', path: '/organizations/:id/kyb-status', description: 'KYB Status Check' },
  ];
  
  for (const endpoint of endpoints) {
    try {
      const testPath = endpoint.path.replace(':id', 'test-id');
      const response = await fetch(`${API_URL}${testPath}`, {
        method: endpoint.method,
      });
      
      const status = response.status;
      const statusText = status === 401 ? '✓ (Auth Required)' : 
                        status === 404 ? '✗ (Not Found)' : 
                        status === 400 ? '✓ (Validation)' :
                        `${status}`;
      
      console.log(`${endpoint.method} ${endpoint.path}: ${statusText}`);
    } catch (error) {
      console.log(`${endpoint.method} ${endpoint.path}: ✗ (Error: ${error.message})`);
    }
  }
}

async function main() {
  console.log('Testing KYC/KYB Flows...\n');
  console.log('API URL:', API_URL);
  
  await checkBackendEndpoints();
  await testKYCFlow();
  await testKYBFlow();
  
  console.log('\n=== TEST COMPLETE ===\n');
}

main().catch(console.error);
