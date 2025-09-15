const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const path = require('path');

const authRoutes = require('./routes/auth.routes');
const pdfRoutes = require('./routes/pdf.routes');
const highlightRoutes = require('./routes/highlight.routes');
const errorMiddleware = require('./middlewares/error.middleware');
const config = require('./config');

const app = express();


const corsOptions = {
  origin: process.env.FRONTEND_URL || 'http://localhost:5173', //  frontend URL
  optionsSuccessStatus: 200,
  exposedHeaders: ['Content-Disposition'], // Important for file downloads
};

// Basic middleware
app.use(helmet());
app.use(cors(corsOptions)); 
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Rate limiter 
app.use(rateLimit({ windowMs: 60 * 1000, max: 120 }));

// Expose uploads folder as static
app.use('/uploads', express.static(path.resolve(config.UPLOAD_DIR)));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/pdfs', pdfRoutes);
app.use('/api/highlights', highlightRoutes);

// Error handler 
app.use(errorMiddleware);

module.exports = app;
