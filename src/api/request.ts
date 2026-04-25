import axios from 'axios';
import { message } from 'antd';

const request = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 10000,
});

request.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  // 认证相关的请求不需要token
  const isAuthRequest = config.url?.startsWith('/auth');
  if (token && !isAuthRequest) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

request.interceptors.response.use(
  (response) => {
    // 如果是下载文件的请求，放行完整的 response，保留 headers
    if (response.config.responseType === 'blob') {
      return response;
    }
    // 默认其他 JSON 接口：剥离外层，只返回核心数据
    return response.data;
  },
  (error) => {
    // Token 过期或无效（401）
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('username');
      message.warning('登录已过期，请重新登录');
      window.location.href = '/login'; // 强制跳转
    } else {
      const errMsg = error.response?.data?.msg || '网络请求失败';
      message.error(errMsg);
    }
    return Promise.reject(error);
  }
);

export default request;