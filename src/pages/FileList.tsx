import React, { useState, useEffect, useMemo } from 'react';
import { 
  Table, Button, Space, Breadcrumb, Tag, message, Modal, Input, Dropdown, 
  Empty, Spin 
} from 'antd';
import type { MenuProps } from 'antd';
import {
  FolderOutlined, FileImageOutlined, FilePdfOutlined, VideoCameraOutlined,
  PlusOutlined, DeleteOutlined,
  CloudUploadOutlined, FolderOpenOutlined, DownloadOutlined, ShareAltOutlined,
  HomeOutlined, MoreOutlined, EditOutlined, SearchOutlined
} from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import type { FileItem, BreadcrumbItem } from '../types';
import UploadModal from '../components/UploadModal';
import {
  getFileList,
  createFolder,
  deleteFiles,
  renameFile,
  moveFiles,
  generateShareLink,
  getDownloadUrl,
  getBatchDownloadUrl
} from '../api/file';
import { useUser } from '../layouts/MainLayout';

// const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const FileList: React.FC = () => {
  const [searchParams] = useSearchParams();
  const category = searchParams.get('category') || 'all';
  const [searchText, setSearchText] = useState('');

  const [loading, setLoading] = useState(false);
  const [dataSource, setDataSource] = useState<FileItem[]>([]);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 10, total: 0 });
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([{ name: '全部文件', id: 'root' }]);
  const [currentFolderId, setCurrentFolderId] = useState<string>('root');
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  // const [renameTarget, setRenameTarget] = useState<FileItem | null>(null);
  // const [newName, setNewName] = useState('');
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [targetParentId, setTargetParentId] = useState('root');
  const [moveFileIds, setMoveFileIds] = useState<string[]>([]);
  const [folderTree, setFolderTree] = useState<FileItem[]>([]);
  const [currentTreePath, setCurrentTreePath] = useState<{name: string; id: string}[]>([{name: '根目录', id: 'root'}]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [shareFileIds, setShareFileIds] = useState<string[]>([]);
  const [expireDays, setExpireDays] = useState<number | null>(null); // null表示永久不过期
  const [shareUrl, setShareUrl] = useState('');
  const [shareCode, setShareCode] = useState('');
  
  // 获取用户上下文
  const { refreshUserProfile, setSelectedFileIds } = useUser();

  // 将表格的选中状态实时同步给全局，供 AI Agent 使用
  useEffect(() => {
    if (setSelectedFileIds) {
      // AntD 的 selectedRowKeys 可能是 string 也可能是 number，我们统一转成 string 发给后端
      setSelectedFileIds(selectedRowKeys.map(key => String(key)));
    }
  }, [selectedRowKeys, setSelectedFileIds]);

  // 获取数据
  const fetchData = async (parentId: string, page = 1, pageSize = 10) => {
    setLoading(true);
    try {
      const res = await getFileList({
        parentId: parentId === 'root' ? undefined : parentId,
        category: category === 'all' ? undefined : category,
        keyword: searchText.trim() || undefined,
        page,
        pageSize
      });
      
      if (res.code === 200) {
        setDataSource(res.data.list);
        setPagination({
          current: res.data.current,
          pageSize: res.data.pageSize,
          total: res.data.total
        });
      }
    } catch (error) {
      console.error('获取文件列表失败:', error);
      message.error('获取文件列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCurrentFolderId('root');
    setBreadcrumbs([{ name: category === 'all' ? '全部文件' : category, id: 'root' }]);
    fetchData('root');
  }, [category]);

  useEffect(() => { fetchData(currentFolderId); }, [currentFolderId]);

  // 搜索过滤
  const filteredData = useMemo(() => {
    if (!searchText.trim()) return dataSource;
    return dataSource.filter(item => item.name.toLowerCase().includes(searchText.toLowerCase()));
  }, [dataSource, searchText]);

  // 格式化文件大小
  const formatFileSize = (bytes: number | null | undefined): string => {
    // 文件夹或大小为null/undefined时显示为'-'
    if (bytes === 0 || bytes === null || bytes === undefined) return '-';
    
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

  // 表格列定义
  const columns = [
    {
      title: '文件名',
      dataIndex: 'name',
      key: 'name',
      width: 350,
      render: (_: string, record: FileItem) => (
        <Space 
          size={8} 
          style={{ cursor: record.isDir ? 'pointer' : 'default' }}
          data-file-name="true"
          onClick={() => {
            // 判断用户是不是在“划选复制文字”
            const selection = window.getSelection();
            if (selection && selection.toString().length > 0) {
              return; // 如果选中了文字，直接 return，不触发点击事件
            }

            // 执行点击逻辑
            if (record.isDir) {
              // 1. 是文件夹：进入下一级
              handleEnterFolder(record);
            } else {
              // 2. 是文件：切换选中状态
              setSelectedRowKeys(prevKeys => {
                const newKeys = [...prevKeys];
                const index = newKeys.indexOf(record.id);
                if (index >= 0) {
                  newKeys.splice(index, 1); // 已选中则取消
                } else {
                  newKeys.push(record.id); // 未选中则添加
                }
                return newKeys;
              });
            }
          }}
        >
          {record.isDir ? <FolderOutlined style={{ color: '#faad14', fontSize: 18 }} /> :
           record.type === 'image' ? <FileImageOutlined style={{ color: '#1890ff', fontSize: 18 }} /> :
           record.type === 'video' ? <VideoCameraOutlined style={{ color: '#722ed1', fontSize: 18 }} /> :
           <FilePdfOutlined style={{ color: '#fa541c', fontSize: 18 }} />}
          <span style={{ fontWeight: 500, color: '#333', fontSize: 14 }}>{record.name}</span>
        </Space>
      ),
    },
    { title: '类型', dataIndex: 'type', key: 'type', width: 90, render: (t: string) => t === 'folder' ? <Tag color="blue">文件夹</Tag> : t },
    { title: '大小', dataIndex: 'size', key: 'size', width: 90, render: (s: number) => formatFileSize(s) },
    { title: '修改时间', dataIndex: 'updateTime', key: 'updateTime', width: 180 },
    {
      title: '操作',
      key: 'action',
      width: 80,
      fixed: 'right' as const,
      render: (_: any, record: FileItem) => (
        <Dropdown menu={{ items: getActionItems(record) }} trigger={['click']}>
          <Button type="text" icon={<MoreOutlined />} style={{ padding: '4px 8px' }} />
        </Dropdown>
      ),
    },
  ];

  const triggerBrowserDownload = (url: string, fileName?: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';

    if (fileName) {
      a.download = fileName;
    }

    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownload = async (record: FileItem) => {
    if (record.isDir) {
      message.warning('暂不支持下载文件夹');
      return;
    }

    try {
      const res = await getDownloadUrl(record.id);

      if (res.code === 200 && res.data) {
        triggerBrowserDownload(res.data.url, res.data.fileName);
        message.success('已加入浏览器下载队列');
      } else {
        message.error(res.msg || '获取下载链接失败');
      }
    } catch (error) {
      console.error('下载失败:', error);
      message.error('下载失败，请稍后重试');
    }
  };

  const handleBatchDownload = async () => {
    if (!selectedRowKeys.length) {
      message.warning('请先选择文件');
      return;
    }

    const selectedFiles = dataSource.filter(item =>
      selectedRowKeys.includes(item.id)
    );

    const downloadableFiles = selectedFiles.filter(item => !item.isDir);
    const folderCount = selectedFiles.length - downloadableFiles.length;

    if (downloadableFiles.length === 0) {
      message.warning('当前选择项中没有可下载的文件');
      return;
    }

    Modal.confirm({
      title: '批量下载',
      content: `即将打包下载 ${downloadableFiles.length} 个文件${folderCount > 0 ? `，已自动跳过 ${folderCount} 个文件夹` : ''}。`,
      okText: '开始打包',
      cancelText: '取消',
      onOk: async () => {
        try {
          message.loading({ content: '正在打包文件，请稍候...', key: 'batchDownload', duration: 0 });

          const res = await getBatchDownloadUrl({
            ids: downloadableFiles.map(file => file.id)
          });

          if (res.code === 200 && res.data) {
            triggerBrowserDownload(res.data.url, res.data.fileName || 'LabLinkAI_批量下载.zip');
            message.success({ content: '批量下载任务已创建', key: 'batchDownload' });
          } else {
            message.error({ content: res.msg || '批量下载失败', key: 'batchDownload' });
          }
        } catch (error) {
          console.error('批量下载失败:', error);
          message.error({ content: '批量下载失败，请稍后重试', key: 'batchDownload' });
        }
      }
    });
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
        const folders = res.data.list.filter((item: FileItem) => item.isDir);
        setFolderTree(folders);
      }
    } catch (error) {
      console.error('获取文件夹列表失败:', error);
    } finally {
      setLoadingFolders(false);
    }
  };

  // 打开移动文件对话框
  const handleOpenMove = (record?: FileItem) => {
    if (record) {
      // 单个文件移动
      setMoveFileIds([record.id]);
    } else {
      // 批量移动
      setMoveFileIds(selectedRowKeys.map(key => key.toString()));
    }
    setTargetParentId('root');
    setCurrentTreePath([{name: '根目录', id: 'root'}]);
    fetchFolders('root');
    setIsMoveModalOpen(true);
  };

  // 进入子文件夹
  const handleEnterTreeFolder = (folder: FileItem) => {
    setTargetParentId(folder.id);
    setCurrentTreePath(prev => [...prev, {name: folder.name, id: folder.id}]);
    fetchFolders(folder.id);
  };

  // 处理移动文件
  const handleMoveConfirm = async () => {
    if (!targetParentId) return message.warning('请选择目标文件夹');
    if (moveFileIds.length === 0) return message.warning('请选择要移动的文件');
    
    try {
      await moveFiles({
        ids: moveFileIds,
        targetParentId: targetParentId
      });
      message.success('文件移动成功');
      setIsMoveModalOpen(false);
      setMoveFileIds([]);
      fetchData(currentFolderId);
    } catch (error) {
      console.error('移动文件失败:', error);
      message.error('移动文件失败');
    }
  };

  const handleSingleDelete = (record: FileItem) => {
    Modal.confirm({
      title: '确认删除',
      content: `确定将 ${record.name} 移入回收站？`,
      okText: '确定',
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteFiles({ ids: [record.id] });
          message.success('删除成功，文件已移入回收站');
          fetchData(currentFolderId);
        } catch (error) {
          console.error('删除文件失败:', error);
          message.error('删除文件失败');
        }
      }
    });
  };

  // 打开分享对话框
  const handleOpenShare = (record?: FileItem) => {
    if (record) {
      // 单个文件分享
      setShareFileIds([record.id]);
    } else {
      // 批量分享
      setShareFileIds(selectedRowKeys.map(key => key.toString()));
    }
    setExpireDays(1);
    setShareUrl('');
    setShareCode('');
    setIsShareModalOpen(true);
  };

  // 生成分享链接
  const handleGenerateShareLink = async () => {
    if (shareFileIds.length === 0) return message.warning('请选择要分享的文件');
    
    try {
      const res = await generateShareLink({
        ids: shareFileIds,
        expireDays: expireDays
      });
      if (res.code === 200 && res.data) {
        setShareUrl(res.data.shareUrl || '');
        setShareCode(res.data.shareCode || '');
        message.success('分享链接生成成功');
      }
    } catch (error) {
      console.error('生成分享链接失败:', error);
      message.error('生成分享链接失败');
    }
  };

  // 复制分享链接
  const handleCopyShareUrl = async () => {
    if (!shareUrl) {
      message.warning('请先生成分享链接');
      return;
    }

    const text = String(shareUrl).trim();

    // 1. HTTPS / localhost 环境优先使用 Clipboard API
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        message.success('分享链接已复制到剪贴板');
        return;
      } catch (error) {
        console.warn('Clipboard API 复制失败，尝试备用方案:', error);
      }
    }

    // 2. HTTP 环境 fallback
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'readonly');

    textarea.style.position = 'fixed';
    textarea.style.left = '0';
    textarea.style.top = '0';
    textarea.style.opacity = '0';
    textarea.style.zIndex = '-1';

    document.body.appendChild(textarea);

    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    let copied = false;

    try {
      copied = document.execCommand('copy');
    } catch (error) {
      console.error('execCommand 复制失败:', error);
    }

    document.body.removeChild(textarea);

    if (copied) {
      message.success('分享链接已复制到剪贴板');
    } else {
      message.error('浏览器阻止了自动复制，请手动选中链接复制');
    }
  };

  const handleOpenShareUrl = () => {
    if (!shareUrl) {
      message.warning('请先生成分享链接');
      return;
    }

    window.open(shareUrl, '_blank', 'noopener,noreferrer');
  };

  const getActionItems = (record: FileItem): MenuProps['items'] => [
    { key: 'download', icon: <DownloadOutlined />, label: '下载', disabled: record.isDir, onClick: () => handleDownload(record) },
    { key: 'share', icon: <ShareAltOutlined />, label: '分享', onClick: () => handleOpenShare(record) },
    { key: 'rename', icon: <EditOutlined />, label: '重命名', onClick: () => handleOpenRename(record) },
    { key: 'move', icon: <FolderOpenOutlined />, label: '移动到...', onClick: () => handleOpenMove(record) },
    { type: 'divider' as const },
    { key: 'delete', icon: <DeleteOutlined />, label: <span style={{ color: '#ff4d4f' }}>删除</span>, danger: true, onClick: () => handleSingleDelete(record) },
  ];

  const handleEnterFolder = (folder: FileItem) => {
    setCurrentFolderId(folder.id);
    setBreadcrumbs(prev => [...prev, { name: folder.name, id: folder.id }]);
  };

  const handleBreadcrumbClick = (idx: number) => {
    const newBc = breadcrumbs.slice(0, idx + 1);
    setBreadcrumbs(newBc);
    setCurrentFolderId(newBc[idx].id);
  };

  const handleOpenRename = (file: FileItem) => {
    let inputValue = file.name;
    
    Modal.confirm({
      title: '重命名',
      icon: null,
      content: <Input 
        defaultValue={file.name} 
        onChange={e => inputValue = e.target.value} 
        autoFocus 
      />,
      onOk: () => {
        if (!inputValue.trim()) {
          message.warning('名称不能为空');
          return Promise.reject(new Error('名称不能为空'));
        }
        return renameFile({
          id: file.id,
          newName: inputValue
        }).then(() => {
          message.success(`"${file.name}" 已重命名为 "${inputValue}"`);
          fetchData(currentFolderId);
        }).catch(error => {
          console.error('重命名失败:', error);
          message.error('重命名失败');
          return Promise.reject(error);
        });
      },
      onCancel: () => {},
    });
  };

  const handleBatchDelete = () => {
    if (!selectedRowKeys.length) return message.warning('请先选择文件');
    Modal.confirm({
      title: '确认删除',
      content: `确定将 ${selectedRowKeys.length} 个文件移入回收站？`,
      onOk: async () => {
        try {
          await deleteFiles({ ids: selectedRowKeys.map(key => key.toString()) });
          message.success('删除成功，文件已移入回收站');
          setSelectedRowKeys([]);
          fetchData(currentFolderId);
        } catch (error) {
          console.error('删除文件失败:', error);
          message.error('删除文件失败');
        }
      }
    });
  };

  const handleCreateFolder = async () => {
    if (!folderName.trim()) return message.warning('请输入名称');
    
    try {
      await createFolder({
        parentId: currentFolderId === 'root' ? 'root' : currentFolderId,
        name: folderName
      });
      message.success(`文件夹 "${folderName}" 创建成功`);
      setIsFolderModalOpen(false);
      setFolderName('');
      // 刷新文件列表
      fetchData(currentFolderId);
    } catch (error) {
      console.error('创建文件夹失败:', error);
      message.error('创建文件夹失败');
    }
  };

  return (
    <div>
      {/* 顶部操作栏 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Space size="middle">
          <Button type="primary" icon={<CloudUploadOutlined />} onClick={() => setIsUploadModalOpen(true)}>上传</Button>
          <Button icon={<PlusOutlined />} onClick={() => setIsFolderModalOpen(true)}>新建文件夹</Button>
          <Button danger icon={<DeleteOutlined />} onClick={handleBatchDelete} disabled={!selectedRowKeys.length}>批量删除</Button>
          <Button icon={<FolderOpenOutlined />} onClick={() => handleOpenMove()} disabled={!selectedRowKeys.length}>批量移动</Button>
          <Button icon={<DownloadOutlined />} disabled={!selectedRowKeys.length} onClick={handleBatchDownload}>批量下载</Button>
          <Button icon={<ShareAltOutlined />} disabled={!selectedRowKeys.length} onClick={() => handleOpenShare()}>批量分享</Button>
        </Space>
        <Input 
          prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />} 
          placeholder="搜索当前目录文件" 
          style={{ width: 260 }} 
          value={searchText} 
          onChange={e => setSearchText(e.target.value)} 
          allowClear 
        />
      </div>

      {/* 面包屑 */}
      <Breadcrumb style={{ marginBottom: 20, fontSize: 14 }}>
        {breadcrumbs.map((item, idx) => (
          <Breadcrumb.Item key={item.id}>
            <span style={{ color: idx === breadcrumbs.length - 1 ? '#333' : '#1890ff', cursor: 'pointer', fontWeight: idx === breadcrumbs.length - 1 ? 500 : 400 }} onClick={() => handleBreadcrumbClick(idx)}>
              {idx === 0 && <HomeOutlined style={{ marginRight: 4 }} />}{item.name}
            </span>
          </Breadcrumb.Item>
        ))}
      </Breadcrumb>

      {/* 文件表格 */}
      <Spin spinning={loading}>
        {filteredData.length === 0 && !loading ? (
          <Empty description="暂无文件" style={{ marginTop: 60 }} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : (
          <Table
            rowKey="id"
            rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
            columns={columns}
            dataSource={filteredData}
            size="middle"
            scroll={{ x: 800 }}
            pagination={{
              ...pagination,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50, 100],
              showTotal: total => `共 ${total} 条`,
              onChange: (p, ps) => fetchData(currentFolderId, p, ps),
              style: { marginTop: 16 },
              locale: {
                items_per_page: '条/页'
              }
            }}
            onRow={(record) => {
              return {
                // 右键菜单
                onContextMenu: (e) => {
                  e.preventDefault();
                  
                  // 右键点击时自动选择当前文件
                  if (!selectedRowKeys.includes(record.id)) {
                    setSelectedRowKeys([record.id]);
                  }
                  
                  // 创建右键菜单
                  const menu = document.createElement('div');
                  menu.style.position = 'fixed';
                  menu.style.top = `${e.clientY}px`;
                  menu.style.left = `${e.clientX}px`;
                  menu.style.background = '#fff';
                  menu.style.border = '1px solid #d9d9d9';
                  menu.style.borderRadius = '6px'; // 调整为与操作框一致的圆角
                  menu.style.boxShadow = '0 2px 12px rgba(0,0,0,0.15)';
                  menu.style.zIndex = '1000';
                  menu.style.minWidth = '140px';
                  menu.style.fontSize = '14px';
                  menu.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
                  
                  // 添加菜单项
                  const actionItems = getActionItems(record);
                  actionItems?.forEach((item) => {
                    if (!item) return;
                    const actionItem = item as any;
                    if (actionItem.type === 'divider') {
                      const divider = document.createElement('div');
                      divider.style.height = '1px';
                      divider.style.background = '#f0f0f0';
                      divider.style.margin = '4px 0';
                      menu.appendChild(divider);
                    } else if (!actionItem.disabled) {
                      const menuItem = document.createElement('div');
                      menuItem.style.padding = '8px 16px';
                      menuItem.style.cursor = 'pointer';
                      menuItem.style.display = 'flex';
                      menuItem.style.alignItems = 'center';
                      menuItem.style.color = actionItem.danger ? '#ff4d4f' : '#333';
                      menuItem.style.transition = 'background-color 0.2s';
                      
                      menuItem.onmouseenter = () => {
                        menuItem.style.background = '#f5f5f5';
                      };
                      menuItem.onmouseleave = () => {
                        menuItem.style.background = 'transparent';
                      };
                      
                      // 图标映射 - 使用 Ant Design 图标的类名
                      const iconMap: {[key: string]: string} = {
                        'download': 'anticon anticon-download',
                        'share': 'anticon anticon-share-alt',
                        'rename': 'anticon anticon-edit',
                        'move': 'anticon anticon-folder-open',
                        'delete': 'anticon anticon-delete'
                      };
                      
                      // 添加图标
                      const iconSpan = document.createElement('span');
                      iconSpan.className = iconMap[actionItem.key] || 'anticon anticon-file';
                      iconSpan.style.marginRight = '8px';
                      menuItem.appendChild(iconSpan);
                      
                      // 添加文本
                      const textSpan = document.createElement('span');
                      textSpan.textContent = typeof actionItem.label === 'string' ? actionItem.label : actionItem.label?.props?.children;
                      menuItem.appendChild(textSpan);
                      
                      // 点击事件
                      menuItem.onclick = () => {
                        if (actionItem.onClick) {
                          actionItem.onClick();
                        }
                        document.body.removeChild(menu);
                      };
                      
                      menu.appendChild(menuItem);
                    }
                  });
                  
                  // 添加到文档
                  document.body.appendChild(menu);
                  
                  // 点击其他地方关闭菜单
                  const closeMenu = () => {
                    if (document.body.contains(menu)) {
                      document.body.removeChild(menu);
                    }
                    document.removeEventListener('click', closeMenu);
                    document.removeEventListener('contextmenu', closeMenu);
                  };
                  
                  setTimeout(() => {
                    document.addEventListener('click', closeMenu);
                    document.addEventListener('contextmenu', closeMenu);
                  }, 0);
                }
              };
            }}
          />
        )}
      </Spin>

      <Modal title="新建文件夹" open={isFolderModalOpen} onOk={handleCreateFolder} onCancel={() => setIsFolderModalOpen(false)}>
        <Input placeholder="请输入文件夹名称" value={folderName} onChange={e => setFolderName(e.target.value)} onPressEnter={handleCreateFolder} />
      </Modal>

      <UploadModal 
        open={isUploadModalOpen} 
        onCancel={() => setIsUploadModalOpen(false)} 
        currentFolderId={currentFolderId} 
        onUploadComplete={async () => {
          await fetchData(currentFolderId);
          // 上传完成后刷新用户信息，更新存储容量
          await refreshUserProfile();
        }} 
      />

      {/* 分享文件对话框 */}
      <Modal
        title="分享文件"
        open={isShareModalOpen}
        onOk={handleGenerateShareLink}
        onCancel={() => setIsShareModalOpen(false)}
        width={500}
        okText={shareUrl ? '重新生成' : '生成链接'}
        cancelText="关闭"
      >
        <div style={{ marginTop: 16 }}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>过期时间</label>
            <select 
              value={expireDays === null ? '永久' : expireDays}
              onChange={(e) => setExpireDays(e.target.value === '永久' ? null : parseInt(e.target.value))}
              style={{ width: '100%', padding: '8px 12px', borderRadius: 4, border: '1px solid #d9d9d9' }}
            >
              <option value={1}>1天</option>
              <option value={30}>30天</option>
              <option value="永久">永久</option>
            </select>
          </div>
          
          {shareUrl && (
            <div style={{ marginTop: 24 }}>
              <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>
                分享下载链接
              </label>

              <div style={{ display: 'flex', alignItems: 'center' }}>
                <input
                  type="text"
                  value={shareUrl}
                  readOnly
                  onClick={(e) => e.currentTarget.select()}
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    borderRadius: '4px 0 0 4px',
                    border: '1px solid #d9d9d9',
                    borderRight: 'none',
                    fontSize: 14
                  }}
                />

                <Button
                  type="primary"
                  onClick={handleCopyShareUrl}
                  style={{ borderRadius: 0 }}
                >
                  复制
                </Button>

                <Button
                  onClick={handleOpenShareUrl}
                  style={{ borderRadius: '0 4px 4px 0' }}
                >
                  打开
                </Button>
              </div>

              <div style={{ marginTop: 8, fontSize: 12, color: '#999', lineHeight: 1.6 }}>
                <div>分享码：{shareCode}</div>
                <div>访客无需登录，打开链接后将直接进入下载；若分享包含多个文件，系统会自动打包为 ZIP。</div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* 移动文件对话框 */}
      <Modal
        title="移动文件"
        open={isMoveModalOpen}
        onOk={handleMoveConfirm}
        onCancel={() => setIsMoveModalOpen(false)}
        width={600}
        okText="确定"
        cancelText="取消"
      >
        <div style={{ marginTop: 16 }}>
          {/* 文件夹路径 */}
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
            {currentTreePath.map((item, index) => (
              <span key={item.id} style={{ display: 'flex', alignItems: 'center' }}>
                <span 
                  style={{ 
                    color: index === currentTreePath.length - 1 ? '#333' : '#1890ff',
                    cursor: index < currentTreePath.length - 1 ? 'pointer' : 'default',
                    marginRight: 8
                  }}
                  onClick={() => {
                    if (index < currentTreePath.length - 1) {
                      const newPath = currentTreePath.slice(0, index + 1);
                      setCurrentTreePath(newPath);
                      const parentId = newPath[newPath.length - 1].id;
                      setTargetParentId(parentId);
                      fetchFolders(parentId);
                    }
                  }}
                >
                  {item.name}
                </span>
                {index < currentTreePath.length - 1 && <span style={{ marginRight: 8 }}>/</span>}
              </span>
            ))}
          </div>
          
          {/* 文件夹列表 */}
          <Spin spinning={loadingFolders}>
            <div style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid #f0f0f0', borderRadius: 4, padding: 8 }}>
              {folderTree.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 20, color: '#999' }}>无子文件夹</div>
              ) : (
                folderTree.map(folder => (
                  <div
                    key={folder.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      padding: '8px 12px',
                      cursor: 'pointer',
                      borderRadius: 4,
                      marginBottom: 4
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#f5f5f5';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                    onClick={() => handleEnterTreeFolder(folder)}
                  >
                    <FolderOutlined style={{ marginRight: 8, color: '#faad14' }} />
                    <span>{folder.name}</span>
                  </div>
                ))
              )}
            </div>
          </Spin>
          
          {/* 选择信息 */}
          <div style={{ marginTop: 16, fontSize: 12, color: '#999' }}>
            已选择 {moveFileIds.length} 个文件/文件夹，目标文件夹：{currentTreePath[currentTreePath.length - 1].name}
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default FileList;