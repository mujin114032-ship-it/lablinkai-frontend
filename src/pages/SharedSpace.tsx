import React, { useState, useEffect } from 'react';
import { Table, Button, Space, message, Avatar, Tag, Input, Spin, Modal, Empty } from 'antd';
import { UserOutlined, SearchOutlined, DownloadOutlined, FolderAddOutlined, FileImageOutlined, FilePdfOutlined, VideoCameraOutlined, AudioOutlined, FileZipOutlined, FileOutlined, FolderOutlined, DeleteOutlined } from '@ant-design/icons';
import { getShareList, saveToMyFiles, getFileList, deleteShareFile } from '../api/file';

interface ShareItem {
  id: string;
  name: string;
  owner: string;
  shareTime: string;
  expires: string;
  size: number;
  type: string;
}

const SharedSpace: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [dataSource, setDataSource] = useState<ShareItem[]>([]);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 10, total: 0 });
  const [searchText, setSearchText] = useState('');
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [selectedShareId, setSelectedShareId] = useState('');
  const [targetParentId, setTargetParentId] = useState('root');
  const [folderTree, setFolderTree] = useState<any[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [currentTreePath, setCurrentTreePath] = useState<{name: string, id: string}[]>([{name: '根目录', id: 'root'}]);

  // 获取共享文件列表
  const fetchShareList = async (page = 1, pageSize = 10) => {
    setLoading(true);
    try {
      const res = await getShareList({ page, pageSize, keyword: searchText });
      if (res.code === 200) {
        setDataSource(res.data.list);
        setPagination({
          current: res.data.current,
          pageSize: res.data.pageSize,
          total: res.data.total
        });
      }
    } catch (error) {
      console.error('获取共享文件列表失败:', error);
      message.error('获取共享文件列表失败');
    } finally {
      setLoading(false);
    }
  };

  // 格式化文件大小
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '-';
    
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

  // 获取文件图标
  const getFileIcon = (type: string) => {
    switch (type) {
      case 'image':
        return <FileImageOutlined style={{ color: '#1890ff', fontSize: 18 }} />;
      case 'video':
        return <VideoCameraOutlined style={{ color: '#722ed1', fontSize: 18 }} />;
      case 'audio':
        return <AudioOutlined style={{ color: '#52c41a', fontSize: 18 }} />;
      case 'zip':
        return <FileZipOutlined style={{ color: '#faad14', fontSize: 18 }} />;
      case 'doc':
        return <FilePdfOutlined style={{ color: '#fa541c', fontSize: 18 }} />;
      default:
        return <FileOutlined style={{ color: '#fa541c', fontSize: 18 }} />;
    }
  };

  // 下载文件
  const handleDownload = async (record: ShareItem) => {
    try {
      // 第一步：获取下载链接
      const baseUrl = import.meta.env.VITE_API_BASE_URL || '/api';
      const response = await fetch(`${baseUrl}/share/download-url?id=${record.id}`, {
        method: 'GET',
        headers: {
          'Authorization': localStorage.getItem('token') || ''
        }
      });
      
      const data = await response.json();
      
      if (data.code === 200) {
        // 第二步：使用返回的url进行下载
        const downloadWindow = window.open(data.data.url, '_blank');
        
        // 检查下载窗口是否成功打开
        if (downloadWindow) {
          // 3秒后检查窗口是否仍打开（可能是404错误）
          setTimeout(() => {
            if (!downloadWindow.closed) {
              // 关闭错误窗口
              downloadWindow.close();
              message.error('下载失败，文件不存在或链接无效');
            }
          }, 3000);
        } else {
          message.error('无法打开下载链接，请检查浏览器设置');
        }
        
        message.success('已加入浏览器下载队列');
      } else {
        message.error(data.msg || '获取下载链接失败');
      }
    } catch (error) {
      console.error('下载失败:', error);
      message.error('下载失败，请稍后重试');
    }
  };

  // 打开转存对话框
  const handleOpenSave = (record: ShareItem) => {
    setSelectedShareId(record.id);
    setTargetParentId('root');
    setCurrentTreePath([{name: '根目录', id: 'root'}]);
    fetchFolders('root');
    setIsSaveModalOpen(true);
  };

  // 获取文件夹列表
  const fetchFolders = async (parentId: string) => {
    setLoadingFolders(true);
    try {
      const res = await getFileList({
        parentId: parentId === 'root' ? undefined : parentId,
        category: 'all',
        page: 1,
        pageSize: 100
      });
      
      if (res.code === 200) {
        // 只保留文件夹
        const folders = res.data.list.filter((item: any) => item.isDir);
        setFolderTree(folders);
      }
    } catch (error) {
      console.error('获取文件夹列表失败:', error);
    } finally {
      setLoadingFolders(false);
    }
  };

  // 进入子文件夹
  const handleEnterFolder = (folder: any) => {
    setTargetParentId(folder.id);
    setCurrentTreePath(prev => [...prev, {name: folder.name, id: folder.id}]);
    fetchFolders(folder.id);
  };

  // 返回上一级文件夹
  const handleBackToParent = () => {
    if (currentTreePath.length > 1) {
      const newPath = currentTreePath.slice(0, -1);
      setCurrentTreePath(newPath);
      const parentId = newPath[newPath.length - 1].id;
      setTargetParentId(parentId);
      fetchFolders(parentId);
    }
  };

  // 处理转存文件
  const handleSaveConfirm = async () => {
    if (!selectedShareId) return message.warning('请选择要转存的文件');
    
    try {
      await saveToMyFiles({
        shareId: selectedShareId,
        targetParentId: targetParentId
      });
      message.success('转存成功');
      setIsSaveModalOpen(false);
      setSelectedShareId('');
    } catch (error) {
      console.error('转存失败:', error);
      message.error('转存失败');
    }
  };

  // 删除共享文件
  const handleDelete = async (record: ShareItem) => {
    try {
      await deleteShareFile([record.id]); // 将单个id作为数组传递
      message.success('删除成功');
      // 刷新共享文件列表
      fetchShareList(pagination.current, pagination.pageSize);
    } catch (error) {
      console.error('删除失败:', error);
      message.error('删除失败');
    }
  };

  // 搜索功能
  const handleSearch = () => {
    fetchShareList(1, pagination.pageSize);
  };

  // 组件加载时获取数据
  useEffect(() => {
    fetchShareList();
  }, []);

  // 表格列定义
  const columns = [
    {
      title: '文件名',
      dataIndex: 'name',
      key: 'name',
      width: 300,
      render: (_: string, record: ShareItem) => (
        <Space size={8}>
          {getFileIcon(record.type)}
          <span style={{ fontWeight: 500, color: '#333', fontSize: 14 }}>{record.name}</span>
        </Space>
      ),
    },
    {
      title: '分享者',
      dataIndex: 'owner',
      key: 'owner',
      width: 120,
      render: (o: string) => (
        <Space>
          <Avatar size="small" icon={<UserOutlined />} />
          <span>{o}</span>
        </Space>
      )
    },
    { title: '分享时间', dataIndex: 'shareTime', key: 'shareTime', width: 180 },
    {
      title: '有效期',
      dataIndex: 'expires',
      key: 'expires',
      width: 120,
      render: (e: string) => (
        <Tag color={e === '永久有效' ? 'green' : 'default'}>{e}</Tag>
      )
    },
    { title: '大小', dataIndex: 'size', key: 'size', width: 100, render: (s: number) => formatFileSize(s) },
    { title: '类型', dataIndex: 'type', key: 'type', width: 80 },
    {
      title: '操作',
      key: 'action',
      width: 240,
      render: (_: any, record: ShareItem) => (
        <Space>
          <Button 
            type="primary" 
            size="small" 
            icon={<DownloadOutlined />} 
            onClick={() => handleDownload(record)}
          >
            下载
          </Button>
          <Button 
            size="small" 
            icon={<FolderAddOutlined />} 
            onClick={() => handleOpenSave(record)}
          >
            转存
          </Button>
          <Button 
            size="small" 
            danger 
            icon={<DeleteOutlined />} 
            onClick={() => handleDelete(record)}
          >
            删除
          </Button>
        </Space>
      )
    },
  ];

  return (
    <div>
      {/* 顶部操作栏 */}
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontWeight: 600 }}>共享空间</h3>
        <Space size="middle">
          <Input 
            prefix={<SearchOutlined />} 
            placeholder="搜索共享文件" 
            style={{ width: 240 }} 
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            onPressEnter={handleSearch}
          />
          <Button type="primary" icon={<SearchOutlined />} onClick={handleSearch}>搜索</Button>
        </Space>
      </div>

      {/* 共享文件列表 */}
      <Spin spinning={loading}>
        {dataSource.length === 0 && !loading ? (
          <Empty description="暂无共享文件" style={{ marginTop: 60 }} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : (
          <Table
            rowKey="id"
            columns={columns}
            dataSource={dataSource}
            size="middle"
            scroll={{ x: 900 }}
            pagination={{
              ...pagination,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50, 100],
              showTotal: total => `共 ${total} 条`,
              onChange: (p, ps) => fetchShareList(p, ps),
              style: { marginTop: 16 },
              locale: {
                items_per_page: '条/页'
              }
            }}
          />
        )}
      </Spin>

      {/* 转存文件对话框 */}
      <Modal
        title="转存到我的文件"
        open={isSaveModalOpen}
        onOk={handleSaveConfirm}
        onCancel={() => setIsSaveModalOpen(false)}
        width={600}
        okText="确定"
        cancelText="取消"
      >
        <div style={{ marginTop: 16 }}>
          {/* 文件夹路径 */}
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
            {currentTreePath.map((item, index) => (
              <Space key={item.id} size={4}>
                <span 
                  style={{ 
                    cursor: index < currentTreePath.length - 1 ? 'pointer' : 'default',
                    color: index < currentTreePath.length - 1 ? '#1890ff' : '#333'
                  }} 
                  onClick={() => index < currentTreePath.length - 1 && handleEnterFolder(currentTreePath[index])}
                >
                  {item.name}
                </span>
                {index < currentTreePath.length - 1 && <span>/</span>}
              </Space>
            ))}
          </div>

          {/* 文件夹列表 */}
          <Spin spinning={loadingFolders}>
            <div style={{ border: '1px solid #d9d9d9', borderRadius: 4, height: 300, overflowY: 'auto' }}>
              {folderTree.length === 0 && !loadingFolders ? (
                <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>该目录下无文件夹</div>
              ) : (
                <div>
                  {currentTreePath.length > 1 && (
                    <div 
                      style={{ 
                        padding: '12px 16px', 
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = '#f5f5f5'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      onClick={handleBackToParent}
                    >
                      <FolderOutlined style={{ marginRight: 8, color: '#faad14' }} />
                      <span style={{ color: '#1890ff' }}>..</span>
                    </div>
                  )}
                  {folderTree.map(folder => (
                    <div 
                      key={folder.id}
                      style={{ 
                        padding: '12px 16px', 
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = '#f5f5f5'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      onClick={() => handleEnterFolder(folder)}
                    >
                      <FolderOutlined style={{ marginRight: 8, color: '#faad14' }} />
                      <span>{folder.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Spin>
        </div>
      </Modal>
    </div>
  );
};

export default SharedSpace;