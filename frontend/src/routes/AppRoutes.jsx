import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import ProtectedRoute from './ProtectedRoute.jsx';
import { usePermissions } from '../context/PermissionContext.jsx';

import LoginPage from '../pages/auth/LoginPage.jsx';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage.jsx';
import UnauthorizedPage from '../pages/auth/UnauthorizedPage.jsx';
import AccountPage from '../pages/auth/AccountPage.jsx';

import DashboardPage from '../pages/dashboard/DashboardPage.jsx';
import MedicineListPage from '../pages/medicines/MedicineListPage.jsx';
import MedicineFormPage from '../pages/medicines/MedicineFormPage.jsx';
import StockOverviewPage from '../pages/inventory/StockOverviewPage.jsx';
import BatchPage from '../pages/inventory/BatchPage.jsx';
import ExpiryMonitorPage from '../pages/inventory/ExpiryMonitorPage.jsx';
import StockAdjustmentPage from '../pages/inventory/StockAdjustmentPage.jsx';
import BillingPage from '../pages/sales/BillingPage.jsx';
import ReorderSuggestionsPage from '../pages/purchases/ReorderSuggestionsPage.jsx';
import PurchaseOrderPage from '../pages/purchases/PurchaseOrderPage.jsx';
import GoodsReceiptPage from '../pages/purchases/GoodsReceiptPage.jsx';
import SupplierPage from '../pages/purchases/SupplierPage.jsx';
import ReportsPage from '../pages/reports/ReportsPage.jsx';
import UserManagementPage from '../pages/admin/UserManagementPage.jsx';
import RoleManagementPage from '../pages/admin/RoleManagementPage.jsx';
import AuditLogPage from '../pages/admin/AuditLogPage.jsx';

// The dashboard is gated on reports:view, so a user without it (the cashier)
// lands on the first page they are actually allowed to open instead of a 403.
function HomeRoute() {
  const { can } = usePermissions();
  if (can('reports', 'view')) return <DashboardPage />;
  if (can('sales', 'create')) return <Navigate to="/billing" replace />;
  if (can('medicines', 'view')) return <Navigate to="/medicines" replace />;
  if (can('purchase_orders', 'view')) return <Navigate to="/purchases" replace />;
  return <UnauthorizedPage />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />

      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<HomeRoute />} />
        <Route path="/account" element={<AccountPage />} />

        <Route path="/billing" element={<ProtectedRoute resource="sales" action="create"><BillingPage /></ProtectedRoute>} />

        <Route path="/medicines" element={<ProtectedRoute resource="medicines" action="view"><MedicineListPage /></ProtectedRoute>} />
        <Route path="/medicines/new" element={<ProtectedRoute resource="medicines" action="create"><MedicineFormPage /></ProtectedRoute>} />
        <Route path="/medicines/:id" element={<ProtectedRoute resource="medicines" action="view"><MedicineFormPage /></ProtectedRoute>} />

        <Route path="/inventory" element={<ProtectedRoute resource="stock" action="view"><StockOverviewPage /></ProtectedRoute>} />
        <Route path="/inventory/expiry" element={<ProtectedRoute resource="batches" action="view"><ExpiryMonitorPage /></ProtectedRoute>} />
        <Route path="/inventory/batches" element={<ProtectedRoute resource="batches" action="view"><BatchPage /></ProtectedRoute>} />
        <Route path="/inventory/adjustments" element={<ProtectedRoute resource="stock" action="view"><StockAdjustmentPage /></ProtectedRoute>} />

        <Route path="/purchases" element={<ProtectedRoute resource="purchase_orders" action="view"><ReorderSuggestionsPage /></ProtectedRoute>} />
        <Route path="/purchases/orders" element={<ProtectedRoute resource="purchase_orders" action="view"><PurchaseOrderPage /></ProtectedRoute>} />
        <Route path="/purchases/orders/new" element={<ProtectedRoute resource="purchase_orders" action="create"><PurchaseOrderPage /></ProtectedRoute>} />
        <Route path="/purchases/orders/:id" element={<ProtectedRoute resource="purchase_orders" action="view"><PurchaseOrderPage /></ProtectedRoute>} />
        <Route path="/purchases/receipts" element={<ProtectedRoute resource="goods_receipt" action="view"><GoodsReceiptPage /></ProtectedRoute>} />
        <Route path="/purchases/suppliers" element={<ProtectedRoute resource="suppliers" action="view"><SupplierPage /></ProtectedRoute>} />

        <Route path="/reports" element={<ProtectedRoute resource="reports" action="view"><ReportsPage /></ProtectedRoute>} />

        <Route path="/admin/users" element={<ProtectedRoute resource="users" action="view"><UserManagementPage /></ProtectedRoute>} />
        <Route path="/admin/roles" element={<ProtectedRoute resource="permissions" action="view"><RoleManagementPage /></ProtectedRoute>} />
        <Route path="/admin/audit" element={<ProtectedRoute resource="audit_logs" action="view"><AuditLogPage /></ProtectedRoute>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
