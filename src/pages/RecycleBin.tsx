import React, { useState, useEffect } from 'react';
import { Table, Button, Space, message, Modal, Empty, Spin, Tag } from 'antd';
import {
  DeleteOutlined, RollbackOutlined, ExclamationCircleOutlined,
  FileImageOutlined, VideoCameraOutlined,
  AudioOutlined, FileZipOutlined, FileOutlined, FolderOutlined, UndoOutlined
} from '@ant-design/icons';
// 确保你的 api/file.ts 里面有这四个方法
import { getRecycleList, restoreFiles, deleteFromRecycle, clearRecycle } from '../api/file';

interface RecycleItem {
  id: string;
  name: string;
  type: string;
  size: number;
  deleteTime: string;
  daysLeft: number;
}

const RecycleBin: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [dataSource, setDataSource] = useState<RecycleItem[]>([]);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 10, total: 0 });
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // 1. 获取回收站列表
  const fetchRecycleList = async (page = 1, pageSize = 10) => {
    setLoading(true);
    try {
      const res = await getRecycleList({ page, pageSize });
      if (res.code === 200) {
        setDataSource(res.data.list);
        setPagination({
          current: res.data.current,
          pageSize: res.data.pageSize,
          total: res.data.total
        });
      }
    } catch (error) {
      console.error('获取回收站列表失败:', error);
      message.error('获取回收站列表失败');
    } finally {
      setLoading(false);
    }
  };

  // 2. 还原文件 (支持单行或批量)
  const handleRestore = async (ids: string[]) => {
    if (ids.length === 0) return message.warning('请选择要还原的文件');
    try {
      await restoreFiles({ ids });
      message.success('还原成功');
      setSelectedRowKeys([]); // 清空勾选
      fetchRecycleList(pagination.current, pagination.pageSize); // 刷新列表
    } catch (error) {
      console.error('还原失败:', error);
    }
  };

  // 3. 彻底删除 (支持单行或批量)
  const handleDelete = async (ids: string[]) => {
    if (ids.length === 0) return message.warning('请选择要删除的文件');
    
    Modal.confirm({
      title: '确认删除',
      icon: <ExclamationCircleOutlined />,
      content: `确定彻底删除这 ${ids.length} 个文件吗？此操作不可恢复。`,
      okText: '确定',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await deleteFromRecycle({ ids });
          message.success('彻底删除成功');
          setSelectedRowKeys([]);
          fetchRecycleList(pagination.current, pagination.pageSize);
        } catch (error) {
          console.error('删除失败:', error);
        }
      }
    });
  };

  // 4. 清空回收站
  const handleClear = () => {
    Modal.confirm({
      title: '清空回收站',
      icon: <ExclamationCircleOutlined />,
      content: '确定清空回收站的所有文件吗？此操作不可恢复。',
      okText: '确定',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await clearRecycle();
          message.success('回收站已清空');
          setSelectedRowKeys([]);
          fetchRecycleList(1, pagination.pageSize);
        } catch (error) {
          console.error('清空失败:', error);
        }
      }
    });
  };

  // 辅助：格式化文件大小
  const formatFileSize = (bytes: number | null): string => {
    if (!bytes || bytes === 0) return '-';
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)}GB`;
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)}KB`;
    return `${bytes}B`;
  };

  // 辅助：获取文件图标
  const getFileIcon = (type: string) => {
    switch (type) {
      case 'folder': return <FolderOutlined style={{ color: '#faad14', fontSize: 18 }} />;
      case 'image': return <FileImageOutlined style={{ color: '#1890ff', fontSize: 18 }} />;
      case 'video': return <VideoCameraOutlined style={{ color: '#722ed1', fontSize: 18 }} />;
      case 'audio': return <AudioOutlined style={{ color: '#52c41a', fontSize: 18 }} />;
      case 'zip': return <FileZipOutlined style={{ color: '#faad14', fontSize: 18 }} />;
      default: return <FileOutlined style={{ color: '#fa541c', fontSize: 18 }} />;
    }
  };

  // 表格列定义
  const columns = [
    {
      title: '文件名',
      dataIndex: 'name',
      key: 'name',
      width: 300,
      render: (_: string, record: RecycleItem) => (
        <Space size={8}>
          {getFileIcon(record.type)}
          <span style={{ fontWeight: 500, color: '#333', fontSize: 14 }}>{record.name}</span>
        </Space>
      ),
    },
    { title: '大小', dataIndex: 'size', key: 'size', width: 100, render: (s: number) => formatFileSize(s) },
    { title: '删除时间', dataIndex: 'deleteTime', key: 'deleteTime', width: 180 },
    { 
      title: '剩余天数', 
      dataIndex: 'daysLeft', 
      key: 'daysLeft', 
      width: 120, 
      render: (days: number) => (
        <Tag color={days <= 3 ? 'red' : days <= 7 ? 'warning' : 'success'}>
          {days}天后清理
        </Tag>
      )
    },
    {
      title: '操作',
      key: 'action',
      width: 180,
      render: (_: any, record: RecycleItem) => (
        <Space>
          <Button type="link" size="small" icon={<UndoOutlined />} onClick={() => handleRestore([record.id])}>
            还原
          </Button>
          <Button type="link" size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete([record.id])}>
            彻底删除
          </Button>
        </Space>
      )
    }
  ];

  // 初始化加载
  useEffect(() => {
    fetchRecycleList();
  }, []);

  return (
    <div>
      {/* 顶部操作栏 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ margin: 0, fontWeight: 600 }}>回收站</h3>
        <Space size="middle">
          <Button type="primary" icon={<RollbackOutlined />} onClick={() => handleRestore(selectedRowKeys.map(k => k.toString()))} disabled={!selectedRowKeys.length}>
            批量还原
          </Button>
          <Button danger icon={<DeleteOutlined />} onClick={() => handleDelete(selectedRowKeys.map(k => k.toString()))} disabled={!selectedRowKeys.length}>
            批量彻底删除
          </Button>
          <Button danger onClick={handleClear} disabled={dataSource.length === 0}>
            清空回收站
          </Button>
        </Space>
      </div>

      {/* 回收站列表 */}
      <Spin spinning={loading}>
        {dataSource.length === 0 && !loading ? (
          <Empty description="回收站是空的" style={{ marginTop: 60 }} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : (
          <Table
            rowKey="id"
            rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
            columns={columns}
            dataSource={dataSource}
            size="middle"
            pagination={{
              ...pagination,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50, 100],
              showTotal: total => `共 ${total} 条`,
              onChange: (p, ps) => fetchRecycleList(p, ps),
              locale: {
                items_per_page: '条/页'
              },
              style: { marginTop: 16 }
            }}
          />
        )}
      </Spin>
    </div>
  );
};

// 正确的导出位置：文件的最后面！
export default RecycleBin;