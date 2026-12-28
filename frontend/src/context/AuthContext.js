import React, { createContext, useState, useEffect, useCallback, useRef } from 'react';
import { authAPI, subscriptionAPI } from '../services/api';

export const AuthContext = createContext();

const readStoredSubjects = () => {
  try {
    const raw = localStorage.getItem('subscribedSubjects');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);
  const [subscribedSubjects, setSubscribedSubjects] = useState(readStoredSubjects);
  const [activePlan, setActivePlan] = useState(() => localStorage.getItem('activePlan') || 'Free Trial');
  const [subscriptionLoading, setSubscriptionLoading] = useState(() => !!localStorage.getItem('token'));
  const skipNextFetchRef = useRef(false);

  const setSubscriptionState = useCallback((subjects, plan = 'Free Trial') => {
    const normalizedSubjects = Array.isArray(subjects) ? subjects : [];
    const normalizedPlan = plan || 'Free Trial';
    localStorage.setItem('subscribedSubjects', JSON.stringify(normalizedSubjects));
    localStorage.setItem('activePlan', normalizedPlan);
    setSubscribedSubjects(normalizedSubjects);
    setActivePlan(normalizedPlan);
  }, []);

  const clearSubscriptionState = useCallback(() => {
    localStorage.removeItem('subscribedSubjects');
    localStorage.removeItem('activePlan');
    setSubscribedSubjects([]);
    setActivePlan('Free Trial');
  }, []);

  const fetchStudentSubscription = useCallback(async () => {
    setSubscriptionLoading(true);
    try {
      const subResp = await subscriptionAPI.getMySubscription();
      if (subResp.data) {
        setSubscriptionState(
          subResp.data.subscribed_subjects || [],
          subResp.data.active_plan || 'Free Trial'
        );
      } else {
        setSubscriptionState([], 'Free Trial');
      }
    } catch (subErr) {
      console.log('No active subscription found on backend, using Free Trial.');
      setSubscriptionState([], 'Free Trial');
    } finally {
      setSubscriptionLoading(false);
    }
  }, [setSubscriptionState]);

  // Initialize user on mount
  useEffect(() => {
    if (token) {
      if (skipNextFetchRef.current) {
        skipNextFetchRef.current = false;
        setLoading(false);
        return;
      }
      fetchUser();
    } else {
      setSubscriptionLoading(false);
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const fetchUser = async () => {
    try {
      const response = await authAPI.getProfile();
      setUser(response.data);

      if (response.data && response.data.loginType) {
        localStorage.setItem('loginType', response.data.loginType);
      }

      // Load active subscriptions securely for student
      if (response.data && response.data.role === 'student') {
        await fetchStudentSubscription();
      } else {
        setSubscriptionLoading(false);
      }
    } catch (error) {
      console.error('Failed to fetch user:', error);
      localStorage.removeItem('token');
      localStorage.removeItem('loginType');
      clearSubscriptionState();
      setSubscriptionLoading(false);
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const register = async (userData) => {
    try {
      const response = await authAPI.register(userData);
      localStorage.setItem('token', response.data.token);
      clearSubscriptionState();
      if (response.data.user && response.data.user.role === 'student') {
        await fetchStudentSubscription();
      } else {
        setSubscriptionLoading(false);
      }
      skipNextFetchRef.current = true;
      setToken(response.data.token);
      setUser(response.data.user);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  };

  const login = async (credentials) => {
    try {
      const response = await authAPI.login(credentials);
      localStorage.setItem('token', response.data.token);
      if (response.data.user && response.data.user.loginType) {
        localStorage.setItem('loginType', response.data.user.loginType);
      }
      clearSubscriptionState();
      if (response.data.user && response.data.user.role === 'student') {
        await fetchStudentSubscription();
      } else {
        setSubscriptionLoading(false);
      }
      skipNextFetchRef.current = true;
      setToken(response.data.token);
      setUser(response.data.user);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('loginType');
    clearSubscriptionState();
    setSubscriptionLoading(false);
    setToken(null);
    setUser(null);
  };

  const value = {
    user,
    token,
    loading,
    subscribedSubjects,
    activePlan,
    subscriptionLoading,
    setSubscriptionState,
    refreshSubscription: fetchStudentSubscription,
    register,
    login,
    logout,
    isAuthenticated: !!token,
    isAdmin: user?.role === 'admin',
    isStudent: user?.role === 'student'
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
