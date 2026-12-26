import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { apiRequest, clearTokens, getAccessToken, setTokens } from "../lib/api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiRequest("/auth/me/");
      setUser(me);
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const login = async (username, password) => {
    const data = await apiRequest(
      "/auth/login/",
      { method: "POST", body: { username, password } },
      { auth: false }
    );
    setTokens(data.access, data.refresh);
    setUser(data.user);
    return data.user;
  };

  const register = async (payload) => {
    const data = await apiRequest(
      "/auth/register/",
      { method: "POST", body: payload },
      { auth: false }
    );
    setTokens(data.access, data.refresh);
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    clearTokens();
    setUser(null);
  };

  const updateUser = (next) => setUser((prev) => ({ ...prev, ...next }));

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser: loadMe, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
