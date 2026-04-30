import request from './request';
import type { FileItem, PageResult, ApiResult } from '../types';

export interface FileListParams {
  parentId?: string;
  category?: string;
  page: number;
  pageSize: number;
  keyword?: string;
}

export interface FileDownloadUrlVO {
  url: string;
  fileName: string;
  expireSeconds: number;
}

export interface PublicShareFileVO {
  id: string;
  name: string;
  isDir: boolean;
  size: number | null;
  type: string;
  updateTime?: string;
}

export interface PublicShareVO {
  shareCode: string;
  expireTime: string | null;
  expired: boolean;
  files: PublicShareFileVO[];
}

export const getPublicShare = (shareCode: string) =>
  request.get<any, ApiResult<PublicShareVO>>(`/share/public/${shareCode}`);

// 获取公开分享的下载链接
export const getPublicShareDownloadUrl = (params: {
  shareCode: string;
  fileId: string;
}) =>
  request.get<any, ApiResult<FileDownloadUrlVO>>('/share/public/download-url', {
    params
  });

// 获取文件下载链接
export const getDownloadUrl = (id: string) =>
  request.get<any, ApiResult<FileDownloadUrlVO>>('/files/download-url', {
    params: { id }
  });

// 批量获取文件下载链接
export const getBatchDownloadUrl = (data: { ids: string[] }) =>
  request.post<any, ApiResult<FileDownloadUrlVO>>('/files/batch-download-url', data);

// 获取文件列表
export const getFileList = (params: FileListParams) => 
  request.get<any, { code: number; data: PageResult<FileItem> }>('/files', { params });

// 新建文件夹
export const createFolder = (data: { parentId: string; name: string }) => 
  request.post('/files/folder', data);

// 批量删除
export const batchDeleteFiles = (ids: string[]) => 
  request.post('/files/delete', { fileIds: ids });

// 上传文件（旧版，用于小文件）
export const uploadFile = (formData: FormData) => 
  request.post('/files/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data'
    }
  });

// 分片上传相关接口
// 预检接口
export interface FileVerifyVO {
  shouldUpload: boolean;
  uploadedChunks: number[];
  status: 'INSTANT_SUCCESS' | 'CAN_UPLOAD' | 'WAITING_UPLOAD' | 'CAN_TAKEOVER';
  progress: number;
  totalChunks: number;
  uploadedCount: number;
  uploadSessionId: string | null;
  pollInterval: number;
  message: string;
}

export const verifyFile = (data: {
  identifier: string;
  filename: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  parentId: string;
}) =>
  request.post<any, ApiResult<FileVerifyVO>>('/files/verify', data);

// 上传分片
export const uploadChunk = (formData: FormData, signal?: AbortSignal) =>
  request.post<any, ApiResult<null>>('/files/chunk', formData, {
    headers: {
      'Content-Type': 'multipart/form-data'
    },
    signal
  });

// 合并分片
export const mergeChunks = (data: {
  identifier: string;
  filename: string;
  totalChunks: number;
  parentId: string;
  uploadSessionId: string;
}) =>
  request.post<any, ApiResult<string>>('/files/merge', data);

// 重命名文件/文件夹
export const renameFile = (data: { id: string; newName: string }) => 
  request.post('/files/rename', data);

// 移动文件/文件夹
export const moveFiles = (data: { ids: string[]; targetParentId: string }) => 
  request.post('/files/move', data);

// 删除文件（移入回收站）
export const deleteFiles = (data: { ids: string[] }) => 
  request.post('/files/delete', data);

// 回收站相关接口
// 获取回收站列表
export const getRecycleList = (params: { page: number; pageSize: number }) => 
  request.get<any, { code: number; data: { list: any[]; total: number; current: number; pageSize: number } }>('/recycle/list', { params });

// 还原文件
export const restoreFiles = (data: { ids: string[] }) => 
  request.post('/recycle/restore', data);

// 彻底删除
export const deleteFromRecycle = (data: { ids: string[] }) => 
  request.post('/recycle/delete', data);

// 清空回收站
export const clearRecycle = () => 
  request.post('/recycle/clear', {});


// 共享空间相关接口
// 获取共享文件列表
export const getShareList = (params: { page: number; pageSize: number; keyword?: string }) => 
  request.get<any, { code: number; data: { list: any[]; total: number; current: number; pageSize: number } }>('/share/list', { params });

// 转存到我的文件
export const saveToMyFiles = (data: { shareId: string; targetParentId: string }) => 
  request.post('/share/save', data);

// 生成分享链接
export interface ShareLinkVO {
  shareUrl: string;
  shareCode: string;
}
export const generateShareLink = (data: {
  ids: string[];
  expireDays: number | null;
}) =>
  request.post<any, ApiResult<ShareLinkVO>>('/files/share', data);

// 删除共享文件
export const deleteShareFile = (ids: string[]) => 
  request.post<any, { code: number; msg: string }>('/share/delete', { ids });