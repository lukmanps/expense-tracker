import api from './api';

export const smsService = {
  listEvents: (params) => api.get('/v1/sms/events', params),
  updateEvent: (id, data) => api.patch(`/v1/sms/events/${id}`, data),
  deleteEvent: (id) => api.delete(`/v1/sms/events/${id}`),
  acceptEvent: (id, data) => api.post(`/v1/sms/events/${id}/accept`, data || {}),
  listDevices: () => api.get('/v1/sms/devices'),
  createDevice: (data) => api.post('/v1/sms/devices', data),
  regenerateDevice: (id) => api.post(`/v1/sms/devices/${id}/regenerate`, {}),
  revokeDevice: (id) => api.delete(`/v1/sms/devices/${id}`),
};
