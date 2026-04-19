# EYEKON Backend API

Backend API for the EYEKON platform - a blockchain-based identity and credential management system.

## Features

- User authentication (email/password and wallet signature)
- Organization management with role-based access control
- Identity NFT creation and management
- Credential issuance and verification
- Blockchain synchronization with Polygon
- IPFS metadata storage via Pinata
- Real-time notifications
- Analytics and reporting

## Tech Stack

- **Framework**: NestJS with TypeScript
- **Database**: MongoDB with Mongoose
- **Blockchain**: Ethereum/Polygon with ethers.js v6
- **Authentication**: JWT + Passport
- **Storage**: IPFS (Pinata) for metadata, Cloudinary for images
- **Testing**: Jest for unit/integration tests

## Prerequisites

- Node.js 18+ and npm
- MongoDB running locally or connection URI
- Polygon RPC access (Alchemy, Infura, or public RPC)
- Pinata account for IPFS
- Cloudinary account for image uploads

## Installation

```bash
npm install
```

## Configuration

Copy `.env.example` to `.env` and configure:

```bash
cp .env.example .env
```

Required environment variables:
- `MONGODB_URI`: MongoDB connection string
- `JWT_SECRET`: Secret key for JWT tokens
- `POLYGON_RPC_URL`: Polygon RPC endpoint
- `PRIVATE_KEY`: Wallet private key for blockchain transactions
- `PINATA_API_KEY`, `PINATA_SECRET_KEY`, `PINATA_JWT`: Pinata credentials
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`: Cloudinary credentials

## Running the App

```bash
# Development
npm run start:dev

# Production
npm run build
npm run start:prod
```

The API will be available at `http://localhost:3000/api`

## Testing

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

## Project Structure

```
src/
├── auth/           # Authentication module
├── users/          # User management
├── organizations/  # Organization management
├── identities/     # Identity NFT management
├── credentials/    # Credential issuance and verification
├── invitations/    # Invitation system
├── content/        # Exclusive content management
├── analytics/      # Analytics and reporting
├── blockchain/     # Blockchain integration
├── ipfs/           # IPFS service
├── cloudinary/     # Cloudinary service
└── common/         # Shared utilities
```

## API Documentation

Once running, API documentation is available at:
- Swagger UI: `http://localhost:3000/api/docs`

## Smart Contracts

The backend interacts with three main smart contracts:
- **AccessControl**: Role-based permissions and organization management
- **IdentityNFT**: ERC-721/ERC-1155 identity tokens
- **CredentialRegistry**: On-chain credential attestations

Contract addresses are configured in `.env` after deployment.

## License

MIT
