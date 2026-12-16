import { api } from './index.js';

export const purchasesApi = {
  purchaseOrders(query) { return api.get('/purchases/orders', { query }); },
  purchaseOrder(id) { return api.get(`/purchases/orders/${id}`); },
  createOrder(body) { return api.post('/purchases/orders', body); },
  approveOrder(id) { return api.post(`/purchases/orders/${id}/approve`, {}); },

  // Goods receipts are mounted as /purchases/grn on the backend.
  receipts(query) { return api.get('/purchases/grn', { query }); },
  createReceipt(body) { return api.post('/purchases/grn', body); },

  suggestions(query) { return api.get('/purchases/suggestions', { query }); },
  medicineSuggestions(query) { return api.get('/purchases/suggestions', { query }); },
  reorderSuggestions(query) { return api.get('/purchases/suggestions', { query }); },

  suppliers(query) { return api.get('/suppliers', { query }); },
  supplierDeals(query) { return api.get('/suppliers', { query }); },
  supplier(id) { return api.get(`/suppliers/${id}`); },
  supplierPerformance(query) { return api.get('/suppliers/performance', { query }); },
  createSupplier(body) { return api.post('/suppliers', body); },
  updateSupplier(id, body) { return api.patch(`/suppliers/${id}`, body); },
  setSupplierPrice(id, body) { return api.post(`/suppliers/${id}/prices`, body); },
};

export { purchasesApi as purchases };
export { purchasesApi as purchaseOrders };
export { purchasesApi as receipts };
export { purchasesApi as createOrder };
export { purchasesApi as createReceipt };
export { purchasesApi as medicineSuggestions };
export { purchasesApi as reorderSuggestions };
export { purchasesApi as suppliers };
export { purchasesApi as supplierDeals };
