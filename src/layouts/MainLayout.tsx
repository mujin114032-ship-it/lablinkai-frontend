import React, { useState, useEffect, createContext, useContext } from 'react';
import { Layout, Menu, Progress, Avatar, Dropdown, Space, Typography, message } from 'antd';
import {
  FolderOutlined, PictureOutlined, FileTextOutlined, VideoCameraOutlined,
  AudioOutlined, FileZipOutlined, DeleteOutlined, ShareAltOutlined,
  CloudServerOutlined, LogoutOutlined, UserOutlined, DownOutlined 
} from '@ant-design/icons';
import { useNavigate, useLocation, Outlet } from 'react-router-dom';
import { getUserProfile, logout } from '../api/user';

// agent接口
import { LabAgentWidget } from '../components/LabAgentWidget';

// 创建用户信息上下文
export const UserContext = createContext<{
  refreshUserProfile: () => Promise<void>;
  setSelectedFileIds: React.Dispatch<React.SetStateAction<string[]>>; // 允许子组件更新选中文件
} | undefined>(undefined);

// 自定义钩子，方便子组件使用
export const useUser = () => {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
};

const { Header, Sider, Content } = Layout;
const { Text } = Typography;

const MainLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState(localStorage.getItem('name') || localStorage.getItem('username') || '用户');
  const [storageUsed, setStorageUsed] = useState(0);
  const [storageTotal, setStorageTotal] = useState(1073741824); // 默认 1GB

  // 用来存放当前云盘中勾选的文献 ID
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);

  const handleMenuClick = ({ key }: { key: string }) => {
    // 切换菜单时，清空之前选中的文件，防止串台
    setSelectedFileIds([]);

    if (key === 'recycle') {
      navigate('/recycle');
    } else if (key === 'share') {
      navigate('/share');
    } else {
      navigate(`/files?category=${key === 'my-files' ? 'all' : key}`);
    }
  };

  // 获取用户信息
  const fetchUserProfile = async () => {
    try {
      const res = await getUserProfile();
      if (res.code === 200) {
        // 优先使用API返回的name，如果没有则使用localStorage中的name，最后使用username
        const nameFromApi = res.data.name;
        const nameFromStorage = localStorage.getItem('name');
        const finalName = nameFromApi || nameFromStorage || res.data.username;
        setUsername(finalName);
        // 更新localStorage中的name
        if (nameFromApi) {
          localStorage.setItem('name', nameFromApi);
        }
        setStorageUsed(res.data.storageUsed);
        setStorageTotal(res.data.storageTotal);
      }
    } catch (error) {
      console.error('获取用户信息失败:', error);
    }
  };

  // 暴露给子组件的刷新方法
  const refreshUserProfile = async () => {
    await fetchUserProfile();
  };

  // 退出登录
  const handleLogout = async () => {
    try {
      await logout();
      // 清除本地存储
      localStorage.removeItem('token');
      localStorage.removeItem('username');
      localStorage.removeItem('name');
      message.success('退出成功');
      navigate('/login');
    } catch (error) {
      console.error('退出登录失败:', error);
      // 即使API调用失败，也清除本地存储并跳转
      localStorage.removeItem('token');
      localStorage.removeItem('username');
      localStorage.removeItem('name');
      navigate('/login');
    }
  };

  const userMenuItems = [
    { key: 'logout', icon: <LogoutOutlined />, label: '退出登录', onClick: handleLogout },
  ];

  // 根据路由参数高亮菜单
  const queryParams = new URLSearchParams(location.search);
  const category = queryParams.get('category') || 'all';
  const selectedKeys = location.pathname === '/recycle' ? ['recycle'] :
                       location.pathname === '/share' ? ['share'] : [category];

  // 组件加载时获取用户信息
  useEffect(() => {
    fetchUserProfile();
  }, []);

  // 格式化存储容量
  const formatStorage = (bytes: number): string => {
    // 1GB = 1024 * 1024 * 1024 bytes
    // 1MB = 1024 * 1024 bytes
    
    if (bytes >= 1024 * 1024 * 1024) {
      return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)}GB`;
    } else if (bytes >= 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
    } else if (bytes >= 1024) {
      return `${(bytes / 1024).toFixed(2)}KB`;
    } else {
      return `${bytes}B`;
    }
  };

  const menuItems = [
    {
      key: 'my-files-group',
      icon: <FolderOutlined />,
      label: '我的文件',
      children: [
        { key: 'all', label: '全部' },
        { key: 'image', icon: <PictureOutlined />, label: '图片' },
        { key: 'doc', icon: <FileTextOutlined />, label: '文档' },
        { key: 'video', icon: <VideoCameraOutlined />, label: '视频' },
        { key: 'audio', icon: <AudioOutlined />, label: '音频' },
        { key: 'other', icon: <FileZipOutlined />, label: '其他' },
      ],
    },
    { key: 'recycle', icon: <DeleteOutlined />, label: '回收站' },
    { key: 'share', icon: <ShareAltOutlined />, label: '共享空间' },
  ];

  return (
    // 把 setSelectedFileIds 传下去，让里面的 Outlet (如 FileList) 可以调用它
    <UserContext.Provider value={{ refreshUserProfile, setSelectedFileIds }}>
      <Layout style={{ minHeight: '100vh' }}>
        {/* 顶部导航栏 */}
        <Header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', background: '#001529', height: 56 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#fff', fontWeight: 600, fontSize: 18 }}>
            <CloudServerOutlined style={{ fontSize: 22 }} /> LabLinkAI
          </div>
          <Dropdown menu={{ items: userMenuItems }} placement="bottomRight">
            <Space style={{ color: 'rgba(255,255,255,0.85)', cursor: 'pointer', padding: '0 8px' }}>
              <Avatar size="small" icon={<UserOutlined />} />
              <span>{username}</span>
              <DownOutlined style={{ fontSize: 10 }} />
            </Space>
          </Dropdown>
        </Header>

        <Layout>
          {/* 左侧菜单栏 */}
          <Sider width={240} style={{ background: '#fff', borderRight: '1px solid #f0f0f0', display: 'flex', flexDirection: 'column' }}>
            <Menu mode="inline" selectedKeys={selectedKeys} items={menuItems} onClick={handleMenuClick} style={{ borderRight: 0, flex: 1, overflowY: 'auto' }} />
            
            {/* 存储容量显示 */}
            <div style={{ padding: '16px 20px', borderTop: '1px solid #f0f0f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>存储</Text>
                <Text type="secondary" style={{ fontSize: 12 }}>{formatStorage(storageUsed)} / {formatStorage(storageTotal)}</Text>
              </div>
              <Progress 
                percent={Math.min((storageUsed / storageTotal) * 100, 100)} 
                size="small" 
                status="active" 
                showInfo={false} 
                strokeColor={
                  (storageUsed / storageTotal) * 100 > 90 ? '#ff4d4f' :
                  (storageUsed / storageTotal) * 100 > 70 ? '#faad14' : '#52c41a'
                } 
              />
            </div>
          </Sider>

          {/* 右侧内容区 */}
          <Layout style={{ background: '#f0f2f5', padding: 20 }}>
            <Content style={{ background: '#fff', padding: 24, borderRadius: 8, minHeight: 0 }}>
              <Outlet />
            </Content>
          </Layout>
        </Layout>
        {/* 在这里挂载 AI Agent，在整个系统的右下角全局悬浮！ */}
        <LabAgentWidget currentUserId={username} selectedFileIds={selectedFileIds} />
      </Layout>
    </UserContext.Provider>
  );
};

export default MainLayout;