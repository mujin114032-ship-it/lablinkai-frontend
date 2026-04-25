import request from './request';

// 获取用户信息
export const getUserProfile = () =>
  request.get<any, { code: number; data: { name: string; username: string; storageUsed: number; storageTotal: number } }>('/users/profile');

// 退出登录
export const logout = () =>
  request.post<any, { code: number; msg: string }>('/users/logout');