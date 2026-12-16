import { api } from './index.js';

export const salesApi = {
  customers(query) { return api.get('/sales/customers', { query }); },
  createCustomer(body) { return api.post('/sales/customers', body); },
  createSale(body) { return api.post('/sales', body); },
  preview(query) { return api.get('/sales/preview', { query }); },
  availability(query) { return api.get('/sales/availability', { query }); },

  // Page-facing names.
  create(body) { return salesApi.createSale(body); },
};

export { salesApi as sales };
export { salesApi as createSale };
export { salesApi as previewSale };
