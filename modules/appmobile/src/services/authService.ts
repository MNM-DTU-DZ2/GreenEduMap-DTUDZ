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

import api from '../utils/Api';
import { LoginRequest, LoginResponse, RegisterRequest, User, ChangePasswordRequest, ResetPasswordRequest, UpdateProfileRequest } from '../types/api';
import AsyncStorage from '@react-native-async-storage/async-storage';

const TOKEN_KEY = '@auth_token';
const USER_KEY = '@user_data';
const REFRESH_TOKEN_KEY = '@refresh_token';

export const authService = {
    // ============================================================================
    // AUTHENTICATION
    // ============================================================================

    login: async (credentials: LoginRequest): Promise<LoginResponse> => {
        try {
            const response = await api.post<Omit<LoginResponse, 'user'>>('/v1/auth/login', { ...credentials, email: credentials.email.trim() });
            const tokens = response.data;
            const profile = await api.get<User>('/v1/auth/me', {
                headers: { Authorization: `Bearer ${tokens.access_token}` },
            });
            const data = { ...tokens, user: profile.data };
            await AsyncStorage.multiSet([
                [TOKEN_KEY, data.access_token],
                [REFRESH_TOKEN_KEY, data.refresh_token],
                [USER_KEY, JSON.stringify(data.user)],
            ]);

            return data;
        } catch (error) {
            throw error;
        }
    },

    register: async (data: RegisterRequest): Promise<LoginResponse> => {
        const email = data.email.trim();
        await api.post<User>('/v1/auth/register', { ...data, email });
        return authService.login({ email, password: data.password }).catch(() => {
            throw new Error('Tài khoản đã được tạo. Vui lòng quay lại đăng nhập.');
        });
    },

    logout: async (): Promise<void> => {
        await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY, REFRESH_TOKEN_KEY, 'token']);
    },

    // ============================================================================
    // PROFILE MANAGEMENT
    // ============================================================================

    getProfile: async (): Promise<User> => {
        const response = await api.get<User>('/v1/auth/me').catch(async error => {
            if (error.response?.status !== 401 || !(await AsyncStorage.getItem(REFRESH_TOKEN_KEY))) throw error;
            const token = await authService.refreshToken();
            return api.get<User>('/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } });
        });
        return response.data;
    },

    updateProfile: async (data: UpdateProfileRequest): Promise<User> => {
        const response = await api.patch<User>('/v1/auth/profile', data);
        await AsyncStorage.setItem(USER_KEY, JSON.stringify(response.data));
        return response.data;
    },

    // ============================================================================
    // TOKEN MANAGEMENT
    // ============================================================================

    getToken: async (): Promise<string | null> => {
        return await AsyncStorage.getItem(TOKEN_KEY);
    },

    getUser: async (): Promise<User | null> => {
        const json = await AsyncStorage.getItem(USER_KEY);
        return json ? JSON.parse(json) : null;
    },

    refreshToken: async (): Promise<string> => {
        const refreshToken = await AsyncStorage.getItem(REFRESH_TOKEN_KEY);
        if (!refreshToken) {
            throw new Error('No refresh token available');
        }

        const response = await api.post<Omit<LoginResponse, 'user'>>('/v1/auth/refresh', {
            refresh_token: refreshToken
        });

        if (response.data.access_token) {
            await AsyncStorage.setItem(TOKEN_KEY, response.data.access_token);
            if (response.data.refresh_token) {
                await AsyncStorage.setItem(REFRESH_TOKEN_KEY, response.data.refresh_token);
            }
            return response.data.access_token;
        }

        throw new Error('Làm mới token thất bại');
    },

    // ============================================================================
    // PASSWORD MANAGEMENT
    // ============================================================================

    changePassword: async (data: ChangePasswordRequest): Promise<void> => {
        await api.post('/auth/change-password', data);
    },

    requestPasswordReset: async (email: string): Promise<void> => {
        await api.post('/auth/forgot-password', { email });
    },

    resetPassword: async (data: ResetPasswordRequest): Promise<void> => {
        await api.post('/auth/reset-password', data);
    },

    // ============================================================================
    // VERIFICATION
    // ============================================================================

    verifyEmail: async (code: string): Promise<void> => {
        await api.post('/auth/verify-email', { code });
    },

    verifyPhone: async (code: string): Promise<void> => {
        await api.post('/auth/verify-phone', { code });
    },

    verifyEkyc: async (data: any): Promise<any> => {
        const response = await api.post('/auth/ekyc/verify', data);
        return response.data;
    },

    // ============================================================================
    // NOTIFICATIONS
    // ============================================================================

    updateFcmToken: async (pushToken: string): Promise<void> => {
        await api.post('/auth/update-fcm-token', { push_token: pushToken });
    },
};

