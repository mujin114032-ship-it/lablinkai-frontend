import React, { useState, useEffect, useRef } from 'react';
import { FloatButton, Card, Input, Button, List, Typography, Spin, Space, message } from 'antd';
import { RobotOutlined, SendOutlined, KeyOutlined, CloseOutlined } from '@ant-design/icons';
import { askAgentApi } from '../api/aiService';
import type { ChatMessage } from '../api/aiService';

const { Text, Paragraph } = Typography;

// 接收云盘当前状态作为 Props
interface LabAgentProps {
  currentUserId: string;
  selectedFileIds?: string[]; // 云盘中勾选的文献 ID 列表
}

export const LabAgentWidget: React.FC<LabAgentProps> = ({ currentUserId, selectedFileIds }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [apiKey, setApiKey] = useState<string>('');
  const [inputKey, setInputKey] = useState<string>('');
  
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 组件挂载时检查是否有 Key
  useEffect(() => {
    const savedKey = localStorage.getItem('USER_DASHSCOPE_KEY');
    if (savedKey) setApiKey(savedKey);
  }, []);

  // 每次消息更新，自动滚动到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // 保存 API Key
  const handleSaveKey = () => {
    if (!inputKey.trim().startsWith('sk-')) {
      message.error('请输入正确的百炼 API Key (sk-开头)');
      return;
    }
    localStorage.setItem('USER_DASHSCOPE_KEY', inputKey.trim());
    setApiKey(inputKey.trim());
    message.success('配置成功！欢迎使用实验室 AI 助手。');
  };

  // 发送问题
  const handleSend = async () => {
    if (!chatInput.trim() || !apiKey) return;

    const newQuestion = chatInput.trim();
    setChatInput(''); // 清空输入框
    
    // 添加用户消息到列表
    const userMsg: ChatMessage = { id: Date.now().toString(), role: 'user', content: newQuestion };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await askAgentApi({
        userId: currentUserId,
        apiKey: apiKey,
        question: newQuestion,
        fileIds: selectedFileIds && selectedFileIds.length > 0 ? selectedFileIds : undefined,
      });

      const aiMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: res.answer,
        sources: res.sources,
      };
      setMessages((prev) => [...prev, aiMsg]);
      
    } catch (error: any) {
      message.error('Agent 罢工了，请检查网络或 API Key 额度');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* 1. 悬浮按钮 (基于 AntD) */}
      <FloatButton
        icon={<RobotOutlined />}
        type="primary"
        style={{ right: 24, bottom: 24, width: 60, height: 60 }}
        onClick={() => setIsOpen(!isOpen)}
        badge={{ dot: true }} // 可以做个小红点吸引注意力
      />

      {/* 2. 聊天面板 (绝对定位在按钮上方) */}
      {isOpen && (
        <Card
          title={
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>🔬 光电文献 Agent</span>
              <CloseOutlined style={{ cursor: 'pointer' }} onClick={() => setIsOpen(false)} />
            </div>
          }
          style={{
            position: 'fixed',
            right: 24,
            bottom: 100,
            width: 400,
            height: 600,
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 6px 16px rgba(0,0,0,0.12)',
            zIndex: 1000,
          }}
          bodyStyle={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0 }}
        >
          {/* 状态 A：新手引导（没有 Key 时） */}
          {!apiKey ? (
            <div style={{ padding: 24 }}>
              <Typography.Title level={5}>首次使用配置</Typography.Title>
              <Paragraph>为了保证实验室额度安全，请配置您专属的百炼大模型 API Key。</Paragraph>
              <Paragraph type="secondary" style={{ fontSize: 12 }}>
                1. 访问阿里云百炼控制台<br/>
                2. 开通通义千问模型<br/>
                3. 生成并复制 API Key
              </Paragraph>
              <Space.Compact style={{ width: '100%', marginTop: 16 }}>
                <Input
                  prefix={<KeyOutlined />}
                  placeholder="sk-..."
                  value={inputKey}
                  onChange={(e) => setInputKey(e.target.value)}
                />
                <Button type="primary" onClick={handleSaveKey}>保存</Button>
              </Space.Compact>
            </div>
          ) : (
            /* 状态 B：正常的聊天界面 */
            <>
              {/* 消息展示区 */}
              <div style={{ flex: 1, overflowY: 'auto', padding: 16, backgroundColor: '#f5f5f5' }}>
                {messages.length === 0 && (
                  <div style={{ textAlign: 'center', marginTop: 100, color: '#999' }}>
                    <RobotOutlined style={{ fontSize: 48, marginBottom: 16 }} />
                    <p>你好！我是实验室 Agent。</p>
                    <p>你可以直接提问，或者在云盘中勾选特定文献后向我提问。</p>
                  </div>
                )}
                
                {messages.map((msg) => (
                  <div key={msg.id} style={{ marginBottom: 16, textAlign: msg.role === 'user' ? 'right' : 'left' }}>
                    <div
                      style={{
                        display: 'inline-block',
                        maxWidth: '85%',
                        padding: '8px 12px',
                        borderRadius: 8,
                        backgroundColor: msg.role === 'user' ? '#1677ff' : '#fff',
                        color: msg.role === 'user' ? '#fff' : '#000',
                        textAlign: 'left',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                      }}
                    >
                      <div>{msg.content}</div>
                      {/* 渲染参考来源 */}
                      {msg.sources && msg.sources.length > 0 && (
                        <div style={{ marginTop: 8, fontSize: 12, color: '#888', borderTop: '1px dashed #eee', paddingTop: 4 }}>
                          参考文献: {Array.from(new Set(msg.sources)).join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {loading && (
                  <div style={{ textAlign: 'left', marginBottom: 16 }}>
                    <Spin size="small" /> <Text type="secondary">正在翻阅文献...</Text>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* 输入区 */}
              <div style={{ padding: 16, borderTop: '1px solid #f0f0f0', backgroundColor: '#fff' }}>
                 {/* 提示当前选中的文献 */}
                 {selectedFileIds && selectedFileIds.length > 0 && (
                  <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                    🎯 当前将基于选中的 {selectedFileIds.length} 篇文献进行提问
                  </Text>
                )}
                <Space.Compact style={{ width: '100%' }}>
                  <Input
                    placeholder="输入问题..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onPressEnter={handleSend}
                    disabled={loading}
                  />
                  <Button type="primary" icon={<SendOutlined />} onClick={handleSend} loading={loading} />
                </Space.Compact>
              </div>
            </>
          )}
        </Card>
      )}
    </>
  );
};