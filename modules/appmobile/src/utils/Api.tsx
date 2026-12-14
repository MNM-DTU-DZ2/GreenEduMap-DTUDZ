/*
 * GreenEduMap-DTUDZ - Open Data Platform for Green Urban Development
 * Copyright (C) 2025 DTU-DZ2 Team
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

import axios from "axios";
import { getToken, removeToken, saveToken } from "./TokenManager";
import { navigate, resetTo } from "../navigation/NavigationService";
import i18n from '../i18n';
import { ErrorModalManager } from './ErrorModalManager.tsx';
import env from '../config/env.ts';

// Types
export interface DashboardStats {
  batches: {
    total: number;
    trend: { value: number; isPositive: boolean; }
  };
  qr_scans: {
    total: number;
    trend: { value: number; isPositive: boolean; }
  };
  products: {
    total: number;
    trend: { value: number; isPositive: boolean; }
  };
}

export interface Batch {
  id: string;
  product_name: string;
  category: string;
  weight: number;
  harvest_date: string;
  cultivation_method: string;
  status: 'active' | 'completed' | 'cancelled';
  image: string;
}

export interface UserProfile {
  full_name: string;
  role: string;
  farm_name: string;
  profile_image: string;
}

let isShowingAuthAlert = false;

const baseUrl = env.API_URL + '/api';

const api = axios.create({
  baseURL: baseUrl,
  timeout: 15000, // 15 seconds
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  maxRedirects: 0,
  validateStatus: function (status) {
    return status >= 200 && status < 400;
  },
});

api.interceptors.request.use(async (config) => {
  const token = await getToken();
  console.log('language', i18n.language);
  config.headers['x-Language'] = i18n.language || 'vi';

  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const MAX_RETRY_ATTEMPTS = 2;

const shouldRetry = (error: any, retryCount: number) => {
  if (retryCount >= MAX_RETRY_ATTEMPTS) return false;
  if (error.config?.method !== 'get') return false;
  if (error.response?.status === 422) return false;
  if (error.response?.status === 403) return false;
  return (
    !error.response ||
    error.code === 'ECONNABORTED' ||
    /timeout/i.test(error.message) ||
    error.response.status === 401 ||
    (error.response.status >= 500 && error.response.status <= 599)
  );
};

api.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error: any) => {
    const config = error.config;
    if (!config || axios.isCancel(error) || config.url?.startsWith('/v1/auth/') || config.url?.startsWith('/v1/user-data/incidents')) {
      return Promise.reject(error);
    }
    
    config.retryCount = config.retryCount || 0;
    
    if (shouldRetry(error, config.retryCount)) {
      config.retryCount += 1;
      const delayMs = Math.min(1000 * (2 ** config.retryCount), 10000);
      await new Promise<void>(resolve => setTimeout(resolve, delayMs));
      
      return api(config);
    }

    if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
      console.log('Timeout after retries:', error);
      removeToken();
      ErrorModalManager.showTimeoutError(() => {
        resetTo('Login');
      });
      return Promise.reject(error);
    }

    if (error.response?.status === 422) {
      return Promise.reject(error);
    }

    // For 401/403 errors
    if (error.response?.status === 401 || error.response?.status === 403) {
      // Check if this is a login request - don't show modal for login failures
      const isLoginRequest = config.url?.includes('/auth/login');

      if (!isLoginRequest) {
        // Only remove token and show modal for authenticated requests that fail
        removeToken();
        if (!isShowingAuthAlert) {
          isShowingAuthAlert = true;

          if (error.response?.status === 401) {
            ErrorModalManager.showSessionExpired(() => {
              isShowingAuthAlert = false;
              resetTo('Login');
            });
          } else {
            ErrorModalManager.showAccessDenied(() => {
              isShowingAuthAlert = false;
              resetTo('Login');
            });
          }
        }
      }

      // Always reject the error so the caller can handle it
      return Promise.reject(error);
    }

    console.log('API error after retries:', {
      url: error.config?.url,
      method: error.config?.method,
      status: error.response?.status,
      message: error.message,
      retryCount: config.retryCount,
    });
    return Promise.reject(error);
  }
);

export default api;
