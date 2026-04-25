import request from './request';

// 认证相关接口

// 获取图形验证码
export const getCaptcha = () => 
  request.get<any, { code: number; data: { uuid: string; img: string }; msg: string }>('/auth/captcha');

// 用户注册
export const register = (data: {
  username: string;
  password: string;
  name: string;
  phone: string;
  uuid: string;
  code: string;
}) => 
  request.post<any, { code: number; data: null; msg: string }>('/auth/register', data);

// 用户登录
export const login = (data: {
  username: string;
  password: string;
  uuid: string;
  code: string;
}) => 
  request.post<any, { code: number; data: { token: string; userId: number; username: string; name: string; role: string }; msg: string }>('/auth/login', data);

// 验证重置身份
export const verifyReset = (data: {
  username: string;
  phone: string;
  uuid: string;
  code: string;
}) => 
  request.post<any, { code: number; data: { resetToken: string }; msg: string }>('/auth/verify-reset', data);

// 执行重置密码
export const resetPassword = (data: {
  resetToken: string;
  newPassword: string;
}) => 
  request.post<any, { code: number; data: null; msg: string }>('/auth/reset-password', data);