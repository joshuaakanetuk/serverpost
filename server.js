const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const { PrismaClient } = require('./generated/prisma/client');
const storageService = require('./services/storage');
const ListingScheduler = require('./services/scheduler');

// Load environment variables
dotenv.config();

const prisma = new PrismaClient();
const app = express();
const PORT = process.env.PORT || 3000;

// Initialize scheduler
const scheduler = new ListingScheduler(prisma);
scheduler.start();

// Middleware
app.use(helmet()); // Security headers
app.use(cors()); // Enable CORS
app.use(morgan('dev')); // Logging
app.use(express.json({ limit: '50mb' })); // Parse JSON bodies with increased limit
app.use(express.urlencoded({ extended: true, limit: '50mb' })); // Parse URL-encoded bodies with increased limit

// Root routes
app.get('/', (req, res) => {
  res.json({
    message: 'Welcome to the Express API',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      api: '/api'
    }
  });
});

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString()
  });
});

// Import and use modular routes
const inventoryRoutes = require('./routes/inventory')(prisma, storageService);
const listingsRoutes = require('./routes/listings')(prisma);
const shipmentsRoutes = require('./routes/shipments')(prisma);
const mediaRoutes = require('./routes/media')(prisma);
const ebayRoutes = require('./routes/ebay')(prisma);

// Mount API routes
app.use('/api/inventory', inventoryRoutes);
app.use('/api/listings', listingsRoutes);
app.use('/api/shipments', shipmentsRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/ebay', ebayRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Cannot ${req.method} ${req.path}`
  });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server is running on http://localhost:${PORT}`);
  console.log(`📝 Environment: ${process.env.NODE_ENV || 'development'}`);
});
