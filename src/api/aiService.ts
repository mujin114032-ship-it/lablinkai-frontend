import axios from 'axios';

// 1. 定义数据类型
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: string[];
}

export interface AskAgentParams {
  userId: string;
  apiKey: string;
  question: string;
  fileIds?: string[];
}

// 2. 封装 Axios 请求
const aiClient = axios.create({
  baseURL: 'http://localhost:8000', // FastAPI 地址
  timeout: 60000, // 大模型推理较慢，超时设长一点
});

export const askAgentApi = async (params: AskAgentParams) => {
  const response = await aiClient.post('/api/ai/chat', {
    user_id: params.userId,
    api_key: params.apiKey,
    question: params.question,
    file_ids: params.fileIds || null,
  });
  return response.data;
};