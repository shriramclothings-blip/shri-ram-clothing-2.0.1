# NOREN Shipment & Logistics Management Portal

## 🚀 Enterprise-Grade Logistics Operations Platform

A complete, production-ready shipment and logistics management system designed for the NOREN e-commerce business. This portal provides comprehensive control over the entire shipment lifecycle, from order receipt to final delivery, returns, and reconciliation.

---

## 📋 Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Installation](#installation)
- [Configuration](#configuration)
- [Development](#development)
- [Project Structure](#project-structure)
- [API Integration](#api-integration)
- [User Roles & Permissions](#user-roles--permissions)
- [Deployment](#deployment)
- [Documentation](#documentation)

---

## 🎯 Overview

The NOREN Shipment Portal is an **independent frontend application** that connects to the existing NOREN backend infrastructure. It reuses:

- ✅ Existing database (PostgreSQL)
- ✅ Existing authentication system (JWT)
- ✅ Existing customer & order data
- ✅ Existing email & WhatsApp integrations
- ✅ Existing image storage (Cloudinary)

**Zero disruption** to the main e-commerce website.

---

## ✨ Features

### Core Modules

#### 1. **Dashboard & Analytics**
- Real-time shipment statistics
- Financial metrics (COD, shipping costs, etc.)
- Operational KPIs
- Performance charts
- Activity feed
- Date range filtering

#### 2. **Order Synchronization**
- Automatic order import from main website
- Real-time order updates
- Duplicate prevention
- Payment status synchronization
- Customer address updates

#### 3. **Shipment Management**
- Complete shipment lifecycle tracking
- Multi-courier support
- AWB generation
- Shipping label generation
- Shipment timeline
- Status management
- Internal notes & customer instructions

#### 4. **Courier Management**
- Multiple courier partner integration
- API-based & manual booking support
- Serviceability checking
- Rate calculation
- Performance metrics
- Courier comparison

#### 5. **Warehouse Operations**
- Multiple warehouse support
- Picking lists
- Task assignment
- Barcode scanning
- Stock verification (linked to main inventory)
- Warehouse activity logs

#### 6. **Packing Management**
- Packing queue
- Product verification
- Barcode validation
- Weight & dimension capture
- Package photography
- Packing slip generation

#### 7. **Dispatch Management**
- Dispatch manifests
- Courier-wise grouping
- Pickup scheduling
- Handover confirmation
- Manifest printing

#### 8. **Delivery Tracking**
- Real-time tracking updates
- Delivery status normalization
- Webhook integration
- Delivery exceptions
- Failed delivery handling
- Customer communication

#### 9. **Returns & RTO**
- Return request management
- Approval workflow
- Reverse pickup booking
- Quality check
- Refund processing
- RTO tracking & resolution

#### 10. **Staff Management**
- 11 distinct user roles
- Granular permissions
- Task assignment
- Performance monitoring
- Activity tracking

#### 11. **Communications**
- WhatsApp notifications (branded templates)
- Email notifications (responsive templates)
- SMS support
- Real-time in-app notifications
- Customer communication logs

#### 12. **Automation Engine**
- Workflow automation
- Rule-based triggers
- Conditional logic
- Action execution
- Error handling & retry
- Execution logs

#### 13. **AI Assistant**
- Natural language queries
- Order intelligence
- Courier recommendations
- Delivery predictions
- Warehouse insights
- Business analytics

#### 14. **Reports & Analytics**
- Daily/Monthly shipment reports
- Courier performance analysis
- Delivery success metrics
- Financial reports
- COD reconciliation
- Staff performance
- Export (CSV/Excel/PDF)

#### 15. **Barcode & Labels**
- Order barcodes
- AWB barcodes
- QR codes
- Thermal label support
- Custom label templates
- Bulk printing

---

## 🏗️ Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                   NOREN Ecosystem                             │
├──────────────────────────────────────────────────────────────┤
│                                                                │
│  ┌────────────────────┐         ┌────────────────────┐       │
│  │  Main E-commerce   │         │  Shipment Portal   │       │
│  │  Website (React)   │         │  (This App)        │       │
│  └─────────┬──────────┘         └─────────┬──────────┘       │
│            │                               │                   │
│            └───────────┬───────────────────┘                   │
│                        │                                       │
│            ┌───────────▼──────────┐                           │
│            │                       │                           │
│            │  Existing Backend     │                           │
│            │  (Node.js + Express)  │                           │
│            │                       │                           │
│            └───────────┬───────────┘                           │
│                        │                                       │
│            ┌───────────▼───────────┐                           │
│            │                        │                           │
│            │  PostgreSQL Database   │                           │
│            │  (Neon - 3 Failovers)  │                           │
│            │                        │                           │
│            └───────────┬────────────┘                           │
│                        │                                       │
│         ┌──────────────┼──────────────┐                        │
│         │              │              │                         │
│    ┌────▼────┐   ┌────▼────┐   ┌────▼────┐                   │
│    │ Redis   │   │Cloudinary│   │WhatsApp │                   │
│    │ Cache   │   │ Storage  │   │   API   │                   │
│    └─────────┘   └──────────┘   └─────────┘                   │
│                                                                │
│  Integrations: Delhivery, Blue Dart, DTDC, Xpressbees, etc.  │
└──────────────────────────────────────────────────────────────┘
```

---

## 🛠️ Tech Stack

### Frontend
- **Framework:** React 18
- **Build Tool:** Vite
- **Styling:** Tailwind CSS 3
- **Routing:** React Router v6
- **State Management:** React Context API + Custom Hooks
- **HTTP Client:** Axios
- **Real-time:** Socket.io Client
- **Charts:** Recharts
- **Icons:** Lucide React
- **Notifications:** React Hot Toast
- **Date Handling:** date-fns
- **Barcode:** react-barcode

### Backend (Existing - Extended)
- **Framework:** Express.js
- **Database:** PostgreSQL (Neon)
- **Authentication:** JWT
- **File Storage:** Cloudinary
- **Email:** Resend API
- **WhatsApp:** Baileys
- **Background Jobs:** node-cron
- **Real-time:** Socket.io

---

## 📦 Installation

### Prerequisites
- Node.js >= 20.0.0
- npm or yarn
- Access to NOREN backend
- PostgreSQL database

### Step 1: Database Setup

```bash
# Navigate to backend directory
cd ../backend

# Run shipment portal migration
node run-shipment-portal-migration.js
```

This will create all necessary database tables, views, triggers, and seed data.

### Step 2: Install Dependencies

```bash
# Navigate to shipment portal directory
cd shipment-portal

# Install dependencies
npm install
```

### Step 3: Configuration

```bash
# Copy environment template
cp .env.example .env

# Edit .env with your configuration
nano .env
```

Required environment variables:

```env
VITE_API_BASE_URL=http://localhost:5000
VITE_MAIN_WEBSITE_URL=http://localhost:5173
VITE_SOCKET_URL=http://localhost:5000
VITE_PORTAL_NAME="NOREN Shipment Portal"
```

---

## ⚙️ Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `VITE_API_BASE_URL` | Backend API URL | `http://localhost:5000` |
| `VITE_MAIN_WEBSITE_URL` | Main e-commerce website URL | `http://localhost:5173` |
| `VITE_SOCKET_URL` | WebSocket server URL | `http://localhost:5000` |
| `VITE_ENABLE_AI_ASSISTANT` | Enable AI features | `true` |
| `VITE_ENABLE_BARCODE_SCANNER` | Enable barcode scanning | `true` |
| `VITE_DEBUG_MODE` | Enable debug logging | `false` |

---

## 🚀 Development

### Start Development Server

```bash
npm run dev
```

The portal will be available at `http://localhost:5174`

### Build for Production

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

---

## 📁 Project Structure

```
shipment-portal/
├── public/                      # Static assets
├── src/
│   ├── assets/                  # Images, fonts, etc.
│   ├── components/              # React components
│   │   ├── common/              # Shared components
│   │   ├── layout/              # Layout components
│   │   ├── dashboard/           # Dashboard widgets
│   │   ├── shipments/           # Shipment components
│   │   ├── courier/             # Courier components
│   │   ├── warehouse/           # Warehouse components
│   │   └── reports/             # Report components
│   ├── contexts/                # React Context providers
│   ├── hooks/                   # Custom React hooks
│   ├── pages/                   # Page components
│   ├── services/                # API services
│   ├── utils/                   # Utility functions
│   ├── config/                  # Configuration files
│   ├── permissions/             # Permission utilities
│   ├── styles/                  # Global styles
│   ├── App.jsx                  # Main App component
│   └── main.jsx                 # Entry point
├── .env.example                 # Environment template
├── package.json                 # Dependencies
├── vite.config.js               # Vite configuration
├── tailwind.config.js           # Tailwind configuration
└── README.md                    # This file
```

---

## 🔌 API Integration

The portal connects to existing NOREN backend APIs. All API endpoints are defined in `src/config/api.js`.

### Authentication

```javascript
// Login
POST /api/auth/login
Body: { email, password }

// Get current user
GET /api/auth/me
Headers: { Authorization: Bearer <token> }
```

### Shipments

```javascript
// List shipments
GET /api/shipments?page=1&limit=20&status=pending

// Create shipment
POST /api/shipments
Body: { order_id, courier_partner_id, ... }

// Get shipment details
GET /api/shipments/:id

// Update tracking
GET /api/shipments/:id/tracking
```

See `src/config/api.js` for complete API reference.

---

## 👥 User Roles & Permissions

### Available Roles

1. **Super Admin** - Complete system access
2. **Admin** - Full operational access
3. **Shipment Manager** - Manage shipments & tracking
4. **Warehouse Manager** - Warehouse operations
5. **Packing Staff** - Packing operations only
6. **Dispatch Staff** - Dispatch & manifests
7. **Courier Operator** - Courier booking
8. **Delivery Coordinator** - Delivery management
9. **Delivery Personnel** - Update deliveries
10. **Customer Support** - View & communicate
11. **Viewer** - Read-only access

### Permission System

Granular permissions control feature access:

- `shipments.view` - View shipments
- `shipments.create` - Create shipments
- `shipments.edit` - Edit shipments
- `courier.book` - Book courier services
- `warehouse.manage` - Manage warehouse
- `returns.approve` - Approve returns
- `financial.view` - View financial data
- `staff.manage` - Manage staff
- `ai.use` - Use AI assistant

Permissions are enforced on both frontend and backend.

---

## 🌐 Deployment

### Production Deployment

#### Option 1: Vercel (Recommended)

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel --prod
```

#### Option 2: Netlify

```bash
# Build
npm run build

# Deploy dist/ folder to Netlify
```

#### Option 3: Self-Hosted

```bash
# Build
npm run build

# Serve dist/ folder with nginx or any static server
```

### Environment Variables (Production)

Set these in your deployment platform:

```env
VITE_API_BASE_URL=https://your-backend.com
VITE_MAIN_WEBSITE_URL=https://norenfashion.in
VITE_SOCKET_URL=https://your-backend.com
```

### CORS Configuration

Update backend CORS to allow shipment portal domain:

```javascript
// backend/server.js
const corsOptions = {
  origin: [
    'https://norenfashion.in',
    'https://shipment.norenfashion.in', // Add this
  ],
  credentials: true,
};
```

---

## 📚 Documentation

### Additional Documentation

- [Database Schema](../backend/migrations/010_create_shipment_portal_tables.sql)
- [Implementation Plan](../SHIPMENT_PORTAL_IMPLEMENTATION_PLAN.md)
- [API Reference](./docs/API.md) - Coming soon
- [User Guide](./docs/USER_GUIDE.md) - Coming soon
- [Admin Guide](./docs/ADMIN_GUIDE.md) - Coming soon

---

## 🤝 Contributing

This is a private project for NOREN. For questions or issues, contact the development team.

---

## 📄 License

Proprietary - NOREN Fashion

---

## 🆘 Support

For support, email: support@norenfashion.in

---

## ✅ Implementation Status

### ✅ Completed (Phase 1)

- [x] Database schema design
- [x] Database migration script
- [x] Project structure
- [x] Configuration files
- [x] Tailwind CSS setup
- [x] API service layer
- [x] Constants & configuration

### 🚧 In Progress (Phase 2-11)

- [ ] Authentication context & hooks
- [ ] Layout components (Sidebar, Header, etc.)
- [ ] Dashboard page & widgets
- [ ] Shipment management pages
- [ ] Courier management
- [ ] Warehouse & packing
- [ ] Dispatch & delivery
- [ ] Returns & RTO
- [ ] Staff management
- [ ] Reports & analytics
- [ ] AI assistant
- [ ] Notifications system
- [ ] Real-time updates
- [ ] Admin integration

---

## 🎯 Next Steps

1. **Complete Authentication System**
   - Create AuthContext
   - Build login page
   - Implement protected routes

2. **Build Layout Components**
   - Sidebar navigation
   - Header with search
   - Main layout wrapper

3. **Develop Dashboard**
   - Statistics cards
   - Charts & graphs
   - Activity feed

4. **Implement Core Features**
   - Shipment management
   - Courier integration
   - Tracking system

---

**Built with ❤️ for NOREN Fashion**
