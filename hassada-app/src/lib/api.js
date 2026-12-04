// Talks to the HASSADA backend.
// Address: EXPO_PUBLIC_API_URL if set, otherwise the computer running `npx expo start` on port 3000,
// so a phone on the same Wi-Fi finds the backend without any setup.
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';

const host = Constants.expoConfig?.hostUri?.split(':')[0];
export const API_URL = process.env.EXPO_PUBLIC_API_URL || (host ? `http://${host}:3000/api` : 'http://localhost:3000/api');

let token = null;
let onSignedOut = () => {};
export const setSignedOutHandler = fn => { onSignedOut = fn; };

export async function loadToken() {
  try { token = await AsyncStorage.getItem('token'); } catch { token = null; }
  return token;
}
export async function saveToken(t) {
  token = t;
  try { t ? await AsyncStorage.setItem('token', t) : await AsyncStorage.removeItem('token'); } catch {}
}

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'offline', `ما نجّمناش نوصلو للخادم (${API_URL}). تثبّتي اللي الخادم خدّام وفي نفس الويفي.`);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) { await saveToken(null); onSignedOut(); }
    throw new ApiError(res.status, data.error?.code, data.error?.message || 'صار مشكل، عاودي');
  }
  return data;
}

// Arabic messages for the error codes the backend sends
export const errorAr = e => ({
  wrong_credentials: 'رقم الهاتف ولا كلمة العبور غالطين.',
  phone_taken: 'الرقم هذا عندو حساب. ادخلي من "عندك حساب؟".',
  not_enough_stock: 'الكمية أكثر من اللي عندك في المخزون. زيدي المحصول قبل.',
  too_many_attempts: 'برشا محاولات. استنّي ربع ساعة وعاودي.',
}[e?.code] || e?.message || 'صار مشكل، عاودي');
