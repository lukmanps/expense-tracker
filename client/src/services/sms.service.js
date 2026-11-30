import api from './api';

export const smsService = {
  listEvents: (params) => api.get('/sms/events', params),
  updateEvent: (id, data) => api.patch(`/sms/events/${id}`, data),
  deleteEvent: (id) => api.delete(`/sms/events/${id}`),
  acceptEvent: (id, data) => api.post(`/sms/events/${id}/accept`, data || {}),
  listDevices: () => api.get('/sms/devices'),
  createDevice: (data) => api.post('/sms/devices', data),
  regenerateDevice: (id) => api.post(`/sms/devices/${id}/regenerate`, {}),
  revokeDevice: (id) => api.delete(`/sms/devices/${id}`),
};
