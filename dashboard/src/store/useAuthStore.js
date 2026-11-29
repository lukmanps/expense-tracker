import { create } from 'zustand';
import api from '../services/api.js';
import useAdminStore from './useAdminStore.js';

const useAuthStore = create((set, get) => ({
  user: null,
  token: localStorage.getItem('admin_token') || null,
  isAuthenticated: false,
  isLoading: true,

  login: async (phone, password) => {
    const data = await api.post('/auth/login', { phone, password });
    localStorage.setItem('admin_token', data.token);
    useAdminStore.getState().reset();
    set({ token: data.token, user: data.user, isAuthenticated: true });
    return data;
  },

  register: async ({ name, phone, email, password }) => {
    const data = await api.post('/auth/register', { name, phone, email, password });
    localStorage.setItem('admin_token', data.token);
    useAdminStore.getState().reset();
    set({ token: data.token, user: data.user, isAuthenticated: true });
    return data;
  },

  logout: () => {
    localStorage.removeItem('admin_token');
    useAdminStore.getState().reset();
    set({ user: null, token: null, isAuthenticated: false });
  },

  fetchUser: async () => {
    const token = get().token;
    if (!token) {
      set({ isLoading: false, isAuthenticated: false });
      return;
    }
    try {
      const data = await api.get('/auth/me');
      set({ user: data.user, isAuthenticated: true, isLoading: false });
    } catch {
      localStorage.removeItem('admin_token');
      useAdminStore.getState().reset();
      set({ user: null, token: null, isAuthenticated: false, isLoading: false });
    }
  },
}));

export default useAuthStore;
