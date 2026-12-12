# 🚀 NOREN Shipment Portal - Quick Start Guide

## Prerequisites

Before you begin, ensure you have:

- ✅ Node.js >= 20.0.0 installed
- ✅ PostgreSQL database (Neon) accessible
- ✅ Existing NOREN backend running
- ✅ Access to backend `.env` file

---

## Step-by-Step Setup

### 1️⃣ Database Migration

Run the shipment portal database migration:

```bash
# Navigate to backend directory
cd backend

# Run the migration
node run-shipment-portal-migration.js
```

**Expected Output:**
```
╔════════════════════════════════════════════════════════════════╗
║   NOREN SHIPMENT & LOGISTICS PORTAL - DATABASE SETUP          ║
╚════════════════════════════════════════════════════════════════╝

📖 Reading migration file...
✅ Migration file loaded successfully

🚀 Starting database migration...

📦 Transaction started
✅ Transaction committed

╔════════════════════════════════════════════════════════════════╗
║                  MIGRATION SUCCESSFUL! ✅                      ║
╚════════════════════════════════════════════════════════════════╝
```

---

### 2️⃣ Install Frontend Dependencies

```bash
# Navigate to shipment portal directory
cd shipment-portal

# Install dependencies
npm install
```

This will install:
- React 18
- Vite
- Tailwind CSS
- Axios
- React Router
- Recharts
- Socket.io Client
- And all other dependencies

---

### 3️⃣ Configure Environment

```bash
# Copy environment template
cp .env.example .env

# Edit the file
nano .env
```

**Required Configuration:**

```env
# Backend API (use your existing backend URL)
VITE_API_BASE_URL=http://localhost:5000

# Main website URL
VITE_MAIN_WEBSITE_URL=http://localhost:5173

# Socket.io server
VITE_SOCKET_URL=http://localhost:5000

# Portal branding
VITE_PORTAL_NAME="NOREN Shipment Portal"

# Feature flags
VITE_ENABLE_AI_ASSISTANT=true
VITE_ENABLE_BARCODE_SCANNER=true
VITE_ENABLE_REAL_TIME_TRACKING=true
```

---

### 4️⃣ Start Development Servers

You need **TWO terminal windows**:

#### Terminal 1: Backend Server

```bash
cd backend
npm start
```

**Expected Output:**
```
✅ DB1 pool created
✅ DB2 pool created
✅ DB3 pool created
🚀 Server running on port 5000
📡 Socket.io server started
```

#### Terminal 2: Shipment Portal

```bash
cd shipment-portal
npm run dev
```

**Expected Output:**
```
  VITE v5.1.0  ready in 1234 ms

  ➜  Local:   http://localhost:5174/
  ➜  Network: use --host to expose
  ➜  press h + enter to show help
```

---

### 5️⃣ Access the Portal

Open your browser and navigate to:

```
http://localhost:5174
```

You should see the **NOREN Shipment Portal Login Page**.

---

### 6️⃣ Login

Use your existing NOREN admin credentials:

```
Email: your.email@norenfashion.in
Password: your_password
```

**Note:** The portal uses the same authentication system as the main NOREN website.

---

## 🎯 What You'll See

After logging in successfully:

1. **Dashboard** - Landing page with coming soon message
2. **Sidebar Navigation** - 15+ menu items (filtered by your permissions)
3. **Header** - Global search, notifications, user menu
4. **User Profile** - Your name, email, and role

---

## 🔧 Development Workflow

### Making Changes

1. **Edit files** in `shipment-portal/src/`
2. **Vite hot reload** will update instantly
3. **Check browser console** for errors
4. **Check terminal** for build warnings

### Common Commands

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Run linter
npm run lint
```

---

## 🐛 Troubleshooting

### Issue: "Cannot connect to backend"

**Solution:**
1. Verify backend is running on port 5000
2. Check `VITE_API_BASE_URL` in `.env`
3. Verify CORS is configured in backend

### Issue: "Login failed"

**Solution:**
1. Check backend logs for authentication errors
2. Verify JWT secret is configured
3. Check if user exists in `src_users` table
4. Verify user role is authorized for portal access

### Issue: "Database error during migration"

**Solution:**
1. Check database connection in backend `.env`
2. Verify PostgreSQL is accessible
3. Check for conflicting table names
4. Review migration error logs

### Issue: "npm install fails"

**Solution:**
1. Check Node.js version: `node --version` (should be >= 20.0.0)
2. Clear npm cache: `npm cache clean --force`
3. Delete `node_modules` and `package-lock.json`
4. Run `npm install` again

### Issue: "Port 5174 already in use"

**Solution:**
1. Kill the process using port 5174
2. Or change port in `vite.config.js`:
   ```javascript
   server: {
     port: 5175, // Different port
   }
   ```

---

## 📁 Project Structure

```
shipment-portal/
├── src/
│   ├── components/      # React components
│   ├── pages/           # Page components
│   ├── contexts/        # React contexts (Auth, etc.)
│   ├── services/        # API services
│   ├── config/          # Configuration files
│   ├── styles/          # Global styles
│   └── utils/           # Utility functions
├── public/              # Static assets
├── .env                 # Environment variables (create this)
└── package.json         # Dependencies
```

---

## 🎨 Customizing Branding

The portal uses Tailwind CSS with custom colors.

### Update Brand Colors

Edit `shipment-portal/tailwind.config.js`:

```javascript
theme: {
  extend: {
    colors: {
      primary: {
        // Your brand's primary color shades
        500: '#YOUR_COLOR',
        600: '#YOUR_COLOR',
        // ...
      },
    },
  },
}
```

### Update Logo

Replace logo in:
- `public/logo.svg`
- Update in `src/components/layout/Sidebar.jsx`

---

## 🔐 User Roles

The portal supports 11 user roles:

1. **Super Admin** - Full access
2. **Admin** - Full operational access
3. **Shipment Manager** - Shipment operations
4. **Warehouse Manager** - Warehouse operations
5. **Packing Staff** - Packing only
6. **Dispatch Staff** - Dispatch operations
7. **Courier Operator** - Courier booking
8. **Delivery Coordinator** - Delivery management
9. **Delivery Personnel** - Delivery updates
10. **Customer Support** - View & communicate
11. **Viewer** - Read-only access

Assign roles in the database `src_users` table.

---

## 📚 Next Steps

Once the portal is running:

1. **Explore the UI** - Navigate through the sidebar
2. **Test Authentication** - Login/logout flow
3. **Check API Integration** - Open browser DevTools Network tab
4. **Review Documentation** - Read `README.md` in `shipment-portal/`
5. **Plan Phase 3** - Start building dashboard statistics

---

## 🆘 Getting Help

If you encounter issues:

1. Check **browser console** for errors
2. Check **terminal logs** for backend/frontend errors
3. Review **documentation** in project files
4. Check **database logs** in PostgreSQL
5. Verify **environment variables** are correct

---

## ✅ Success Checklist

Before proceeding to Phase 3, verify:

- [ ] Database migration completed successfully
- [ ] Backend server starts without errors
- [ ] Frontend server starts on port 5174
- [ ] Login page loads correctly
- [ ] Authentication works (can login)
- [ ] Dashboard page loads after login
- [ ] Sidebar navigation renders
- [ ] No console errors
- [ ] API calls reach backend (check Network tab)
- [ ] User permissions are checked correctly

---

## 🎉 You're Ready!

If all steps completed successfully, you now have:

✅ Database schema with 21 tables  
✅ Working authentication system  
✅ Professional UI with sidebar navigation  
✅ API service layer configured  
✅ Permission-based access control  
✅ Development environment ready  

**Next:** Begin Phase 3 - Core Shipment Management

---

**Happy Coding! 🚀**  
**Built for NOREN Fashion**
