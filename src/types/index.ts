// 定义文件数据结构
export interface FileItem {
  id: string;
  name: string;
  type: 'folder' | 'image' | 'doc' | 'video' | 'audio' | 'other';
  size: number; // 字节
  updateTime: string;
  isDir: boolean;
  parentId?: string;
  keyword?: string; // 搜索关键词
}

// 分页数据结构
export interface PageResult<T> {
  list: T[];
  total: number;
  current: number;
  pageSize: number;
}

// 面包屑结构
export interface BreadcrumbItem {
  name: string;
  id: string;
}
