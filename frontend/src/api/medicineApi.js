import { api } from './index.js';

export const medicineApi = {
  list(query) { return api.get('/medicines', { query }); },
  get(id) { return api.get(`/medicines/${id}`); },
  create(body) { return api.post('/medicines', body); },
  update(id, body) { return api.patch(`/medicines/${id}`, body); },
  meta() { return api.get('/medicines/meta'); },
  substitutes(medicineId) { return api.get(`/medicines/${medicineId}/substitutes`); },
};

export { medicineApi as medicines };
