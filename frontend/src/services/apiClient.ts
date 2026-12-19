import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export const AUTH_TOKEN_STORAGE_KEY = '@7bank_auth_token';
export const REFRESH_TOKEN_STORAGE_KEY = '@7bank_refresh_token';

const DEFAULT_BASE_URL =
  Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '') || DEFAULT_BASE_URL;

export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  timestamp: string;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  requireAuth = true,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (requireAuth) {
    const token = await AsyncStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    if (token && !token.startsWith('mock_token_')) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;

  if (!response.ok || (payload && payload.success === false)) {
    const errMsg =
      payload?.message || `Yêu cầu thất bại (HTTP ${response.status})`;
    throw new Error(errMsg);
  }

  if (!payload) {
    throw new Error('Máy chủ trả về dữ liệu không hợp lệ.');
  }

  return payload.data;
}

