import { api } from './apiClient.js';

export const authApi = {
  login(body) { return api.post('/auth/login', body, { skipAuthRetry: true }); },
  refresh() { return api.post('/auth/refresh', undefined, { skipAuthRetry: true }); },
  me() { return api.get('/auth/me'); },
  changePassword(body) { return api.post('/auth/password', body); },
  forgotPassword(body) { return api.post('/auth/forgot-password', body); },
  customers(query) { return api.get('/sales/customers', { query }); },
  createCustomer(body) { return api.post('/sales/customers', body); },
  logout() { return api.post('/auth/logout', undefined, { skipAuthRetry: true }); },
};

export const auth = authApi;
export const changePassword = authApi.changePassword;
export const forgotPassword = authApi.forgotPassword;
export const customers = authApi.customers;
export const createCustomer = authApi.createCustomer;
export const me = authApi.me;
export const refresh = authApi.refresh;
export const login = authApi.login;
export const logout = authApi.logout;
