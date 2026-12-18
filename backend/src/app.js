import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.config.js';
import { apiLimiter } from './middleware/rateLimit.middleware.js';
import { requestContext, recordActor, requestLogger } from './middleware/audit.middleware.js';
import { authenticate } from './middleware/auth.middleware.js';
import { loadLimits } from './middleware/limits.middleware.js';
import { errorHandler, notFound } from './middleware/error.middleware.js';

import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import roleRoutes from './routes/role.routes.js';
import permissionRoutes from './routes/permission.routes.js';
import medicineRoutes from './routes/medicine.routes.js';
import batchRoutes from './routes/batch.routes.js';
import inventoryRoutes from './routes/inventory.routes.js';
import salesRoutes from './routes/sales.routes.js';
import purchaseRoutes from './routes/purchase.routes.js';
import supplierRoutes from './routes/supplier.routes.js';
import reportRoutes from './routes/report.routes.js';
import auditRoutes from './routes/audit.routes.js';
//export
export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: env.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestContext);
  app.use(requestLogger);
  app.use('/api', apiLimiter);

  app.get('/api/health', (req, res) => res.json({ ok: true, data: { status: 'up' } }));

  app.use('/api/auth', authRoutes);

  // Everything below requires a valid access token.
  app.use('/api', authenticate, recordActor, loadLimits);

  app.use('/api/users', userRoutes);
  app.use('/api/roles', roleRoutes);
  app.use('/api/permissions', permissionRoutes);
  app.use('/api/medicines', medicineRoutes);
  app.use('/api/batches', batchRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/sales', salesRoutes);
  app.use('/api/purchases', purchaseRoutes);
  app.use('/api/suppliers', supplierRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/audit', auditRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
