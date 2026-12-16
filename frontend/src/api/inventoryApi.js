import { api } from './index.js';

export const inventoryApi = {
  overview(query) { return api.get('/inventory/overview', { query }); },
  ledger(query) { return api.get('/inventory/ledger', { query }); },
  writeOff(body) { return api.post('/inventory/write-off', body); },
  adjust(body) { return api.post('/inventory/adjust', body); },
  reorderSuggestions(query) { return api.get('/inventory/reorder-suggestions', { query }); },
  stockTurnover(query) { return api.get('/reports/stock-turnover', { query }); },
  exportUrl(path) { return `/api/reports/export/${path}`; },

  batches(query) { return api.get('/batches', { query }); },
  batchNextNo(medicineId) { return api.get('/batches/next-no', { query: { medicineId } }); },
  batchCreate(body) { return api.post('/batches', body); },
  batchUpdate(id, body) { return api.put(`/batches/${id}`, body); },
  batchDelete(id) { return api.del(`/batches/${id}`); },

  // Inventory screens use these names.
  list(query) { return inventoryApi.batches(query); },
  create(body) { return inventoryApi.batchCreate(body); },
  update(id, body) { return inventoryApi.batchUpdate(id, body); },
  remove(id) { return inventoryApi.batchDelete(id); },
  expiring(query) { return api.get('/batches/expiring', { query }); },
  expiryBuckets(query) { return api.get('/batches/expiry-buckets', { query }); },
  suggestedDiscounts(query) { return api.get('/batches/suggested-discounts', { query }); },
  nextNo(medicineId) { return inventoryApi.batchNextNo(medicineId); },
  quarantine(id, reason) { return api.post(`/batches/${id}/quarantine`, { reason }); },
};

export { inventoryApi as inventory };
export { inventoryApi as batches };
export { inventoryApi as reorderSuggestions };
export { inventoryApi as writeOff };
export { inventoryApi as ledger };
