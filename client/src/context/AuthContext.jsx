import React, { createContext, useState, useEffect, useContext } from 'react';
import api from '../api/client';
import toast from 'react-hot-toast';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Full-screen welcome overlay shown on login. `visible` drives the CSS
  // opacity transition; `welcome` itself is cleared after the fade-out
  // finishes so the overlay unmounts (and stops blocking clicks) entirely.
  const [welcome, setWelcome] = useState(null);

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

      // Time-of-day greeting, shown as a full-screen overlay on every
      // login. Falls back to "Hello" outside typical morning/afternoon/
      // evening hours since "Good night" reads oddly as a login greeting.
      const hour = new Date().getHours();
      const timeGreeting =
        hour < 12 ? 'Good morning' :
        hour < 17 ? 'Good afternoon' :
        hour < 21 ? 'Good evening' :
        'Hello';
      const firstName = res.data.user?.name?.split(' ')[0] || '';
      const message = `${timeGreeting}${firstName ? ', ' + firstName : ''}!`;

      setWelcome({ message, visible: true });
      // Stay fully visible for 2.2s, then fade out over 0.5s (matches the
      // duration-500 transition below), then unmount so it stops
      // intercepting clicks once fully transparent.
      setTimeout(() => setWelcome(w => (w ? { ...w, visible: false } : w)), 2200);
      setTimeout(() => setWelcome(null), 2700);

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

  return (
    <AuthContext.Provider value={value}>
      {children}
      {welcome && (
        <div
          className={`fixed inset-0 z-[100] flex items-center justify-center bg-white transition-opacity duration-500 ${
            welcome.visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <p className="text-3xl md:text-4xl font-semibold text-stone-800 text-center px-6">
            {welcome.message}
          </p>
        </div>
      )}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);