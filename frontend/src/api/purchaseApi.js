import { api } from './apiClient.js';

export const purchases = {
  suggestions: () => api.get('/purchases/suggestions'),
  orders: (params) => api.get('/purchases/orders', params),
  order: (id) => api.get(`/purchases/orders/${id}`),
  createOrder: (payload) => api.post('/purchases/orders', payload),
  approveOrder: (id) => api.post(`/purchases/orders/${id}/approve`, {}),
  grns: () => api.get('/purchases/grn'),
  receive: (payload) => api.post('/purchases/grn', payload),
  forecast: () => api.get('/purchases/forecast'),
};

export const suppliers = {
  list: (search) => api.get('/suppliers', { search }),
  get: (id) => api.get(`/suppliers/${id}`),
  create: (payload) => api.post('/suppliers', payload),
  update: (id, payload) => api.patch(`/suppliers/${id}`, payload),
  setPrice: (id, payload) => api.post(`/suppliers/${id}/prices`, payload),
  performance: () => api.get('/suppliers/performance'),
};
