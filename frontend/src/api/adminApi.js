import { api } from './index.js';

export const adminApi = {
  users(query) { return api.get('/users', { query }); },
  user(id) { return api.get(`/users/${id}`); },
  branches(query) { return api.get('/users/branches', { query }); },

  roles(query) { return api.get('/roles', { query }); },
  role(id) { return api.get(`/roles/${id}`); },
  rolePermissions(query) { return api.get('/permissions/catalogue', { query }); },
  createRole(body) { return api.post('/roles', body); },
  updateRole(id, body) { return api.patch(`/roles/${id}`, body); },
  setRolePermissions(id, permission_ids, adminPassword) {
    return api.put(`/roles/${id}/permissions`, { permission_ids, adminPassword });
  },

  auditLog(query) { return api.get('/audit', { query }); },
  auditStats() { return api.get('/audit/stats'); },
  auditLogins(query) { return api.get('/audit/logins', { query }); },

  createUser(body) { return api.post('/users', body); },
  updateUser(id, body) { return api.patch(`/users/${id}`, body); },
  deleteUser(userId, adminPassword) { return api.post(`/users/${userId}/deactivate`, { adminPassword }); },
  reactivateUser(userId, adminPassword) { return api.post(`/users/${userId}/reactivate`, { adminPassword }); },
};

export { adminApi as admin };
export { adminApi as users };
export { adminApi as branches };
export { adminApi as roles };
export { adminApi as rolePermissions };
export { adminApi as createRole };
export { adminApi as updateRole };
export { adminApi as auditLog };
export { adminApi as createUser };
export { adminApi as updateUser };
export { adminApi as deleteUser };
