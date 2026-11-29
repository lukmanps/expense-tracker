import api from './api';

export const transferService = {
  list: (params) => api.get('/transfers', params),
  getById: (id) => api.get(`/transfers/${id}`),
  create: (data) => api.post('/transfers', data),
  update: (id, data) => api.patch(`/transfers/${id}`, data),
  delete: (id) => api.delete(`/transfers/${id}`),
};
