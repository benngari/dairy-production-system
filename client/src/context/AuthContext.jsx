import React, { createContext, useState, useEffect, useContext } from 'react';
import api from '../api/client';
import toast from 'react-hot-toast';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      api.get('/auth/me')
        .then(res => setUser(res.data))
        .catch(() => {
          localStorage.removeItem('token');
          setUser(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

    const login = async (email, password) => {
    try {
      const res = await api.post('/auth/login', { email, password });
      localStorage.setItem('token', res.data.token);
      setUser(res.data.user);

      // Time-of-day greeting toast, shown on every login. Falls back to
      // "Hello" outside typical morning/afternoon/evening hours (e.g. very
      // late night) since "Good night" reads oddly as a login greeting.
      const hour = new Date().getHours();
      const timeGreeting =
        hour < 12 ? 'Good morning' :
        hour < 17 ? 'Good afternoon' :
        hour < 21 ? 'Good evening' :
        'Hello';
      const firstName = res.data.user?.name?.split(' ')[0] || '';
      toast.success(`${timeGreeting}${firstName ? ', ' + firstName : ''}!`);

      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login failed');
      return false;
    }
  };

  const register = async (name, email, password, role) => {
    try {
      const res = await api.post('/auth/register', { name, email, password, role });
      if (res.data.pending) {
        toast.success(res.data.message || 'Registration submitted. Waiting for admin approval.');
        return 'pending';
      }
      localStorage.setItem('token', res.data.token);
      setUser(res.data.user);
      toast.success('Registered successfully');
      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Registration failed');
      return false;
    }
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (err) {
      // Don't block logout on a network/API hiccup — still clear local
      // session either way. The event just won't be recorded this time.
    }
    localStorage.removeItem('token');
    setUser(null);
    toast.success('Logged out');
  };


  const value = { user, loading, login, register, logout };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);