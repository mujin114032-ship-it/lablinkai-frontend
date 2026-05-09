import React, { useRef, useState } from 'react';
import { Modal, Upload, message, Progress } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import type { UploadFile, UploadProps } from 'antd/es/upload/interface';
import { verifyFile, uploadChunk, mergeChunks } from '../api/file';
import {
  calculateFileSHA256,
  generateChunks,
  runConcurrentTasks,
  filterUploadedChunks,
  CHUNK_SIZE,
  CONCURRENCY_LIMIT
} from '../utils/upload';

const { Dragger } = Upload;

const AGENT_SUPPORTED_EXTENSIONS = new Set(['pdf', 'doc', 'docx', 'txt', 'md', 'html']);

const getFileExtension = (fileName: string) => {
  const index = fileName.lastIndexOf('.');
  return index >= 0 ? fileName.slice(index + 1).toLowerCase() : '';
};

const showUploadKnowledgeHint = (fileName: string) => {
  const extension = getFileExtension(fileName);
  if (AGENT_SUPPORTED_EXTENSIONS.has(extension)) {
    message.info('文字类文件已上传，系统将自动同步到私有 Agent 知识库。');
    message.info('文件同步后会自动解析入库，状态可能需要等待数秒刷新。');
  } else {
    message.info('文件已上传。该类型不会进入 Agent 知识库。');
  }
};

interface UploadModalProps {
  open: boolean;
  onCancel: () => void;
  currentFolderId: string;
  onUploadComplete?: () => void;
}

type VerifyStatus =
  | 'INSTANT_SUCCESS'
  | 'CAN_UPLOAD'
  | 'WAITING_UPLOAD'
  | 'CAN_TAKEOVER';

interface VerifyData {
  shouldUpload: boolean;
  uploadedChunks: number[];
  status: VerifyStatus;
  progress: number;
  totalChunks: number;
  uploadedCount: number;
  uploadSessionId: string | null;
  pollInterval: number;
  message: string;
}

const UploadModal: React.FC<UploadModalProps> = ({
  open,
  onCancel,
  currentFolderId,
  onUploadComplete
}) => {
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [uploadProgress, setUploadProgress] = useState<{ [key: string]: number }>({});
  const [hashProgress, setHashProgress] = useState<{ [key: string]: number }>({});

  const abortControllersRef = useRef<{ [key: string]: AbortController }>({});
  const pollingTimersRef = useRef<{ [key: string]: number }>({});
  const uploadSessionIdsRef = useRef<{ [key: string]: string }>({});

  /**
   * 文件唯一前端 key
   * 加上 lastModified，避免同名同大小文件互相覆盖进度
   */
  const getFileKey = (file: File) => {
    return `${file.name}_${file.size}_${file.lastModified}`;
  };

  /**
   * 只发送 verify 请求，不重新计算 SHA-256
   */
  const requestVerifyByMeta = async (
    file: File,
    parentId: string,
    identifier: string,
    totalChunks: number
  ) => {
    return verifyFile({
      identifier,
      filename: file.name,
      totalSize: file.size,
      chunkSize: CHUNK_SIZE,
      totalChunks,
      parentId
    });
  };

  /**
   * 首次预检：计算 SHA-256 + 发送 verify
   */
  const requestVerify = async (file: File, parentId: string) => {
    const fileKey = getFileKey(file);

    setHashProgress(prev => ({ ...prev, [fileKey]: 0 }));

    const identifier = await calculateFileSHA256(file, progress => {
      setHashProgress(prev => ({ ...prev, [fileKey]: progress }));
    });

    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

    const verifyResponse = await requestVerifyByMeta(
      file,
      parentId,
      identifier,
      totalChunks
    );

    setHashProgress(prev => {
      const next = { ...prev };
      delete next[fileKey];
      return next;
    });

    return {
      verifyResponse,
      identifier,
      totalChunks
    };
  };

  /**
   * 清理单个文件的上传任务
   */
  const cleanupFileTask = (fileKey: string) => {
    const controller = abortControllersRef.current[fileKey];
    if (controller) {
      controller.abort();
      delete abortControllersRef.current[fileKey];
    }

    const timer = pollingTimersRef.current[fileKey];
    if (timer) {
      clearInterval(timer);
      delete pollingTimersRef.current[fileKey];
    }

    delete uploadSessionIdsRef.current[fileKey];

    setHashProgress(prev => {
      const next = { ...prev };
      delete next[fileKey];
      return next;
    });

    setUploadProgress(prev => {
      const next = { ...prev };
      delete next[fileKey];
      return next;
    });
  };

  /**
   * 清理所有上传任务
   */
  const cleanupAllTasks = () => {
    Object.keys(abortControllersRef.current).forEach(fileKey => {
      abortControllersRef.current[fileKey].abort();
      delete abortControllersRef.current[fileKey];
    });

    Object.keys(pollingTimersRef.current).forEach(fileKey => {
      clearInterval(pollingTimersRef.current[fileKey]);
      delete pollingTimersRef.current[fileKey];
    });

    uploadSessionIdsRef.current = {};
    setHashProgress({});
    setUploadProgress({});
  };

  /**
   * 开始轮询共享上传进度
   */
  const startPollingVerify = (
    file: File,
    parentId: string,
    identifier: string,
    totalChunks: number,
    interval: number,
    onSuccess: any,
    onError: any,
    onProgress: any
  ) => {
    const fileKey = getFileKey(file);

    if (pollingTimersRef.current[fileKey]) {
      clearInterval(pollingTimersRef.current[fileKey]);
      delete pollingTimersRef.current[fileKey];
    }

    const timer = window.setInterval(async () => {
      try {
        const verifyResponse = await requestVerifyByMeta(
          file,
          parentId,
          identifier,
          totalChunks
        );

        if (verifyResponse.code !== 200 || !verifyResponse.data) {
          clearInterval(timer);
          delete pollingTimersRef.current[fileKey];

          message.error(verifyResponse.msg || '预检失败');
          onError?.(new Error(verifyResponse.msg || '预检失败'));
          return;
        }

        const data = verifyResponse.data as VerifyData;

        if (data.status === 'WAITING_UPLOAD') {
          setUploadProgress(prev => ({ ...prev, [fileKey]: data.progress }));
          onProgress?.({ percent: data.progress });
          return;
        }

        clearInterval(timer);
        delete pollingTimersRef.current[fileKey];

        if (data.status === 'INSTANT_SUCCESS') {
          setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
          onProgress?.({ percent: 100 });

          message.success('文件已保存到你的网盘');
          showUploadKnowledgeHint(file.name);
          onSuccess?.(verifyResponse);
          onUploadComplete?.();

          setTimeout(() => {
            setUploadProgress(prev => {
              const next = { ...prev };
              delete next[fileKey];
              return next;
            });
          }, 2000);

          return;
        }

        if (data.status === 'CAN_TAKEOVER' || data.status === 'CAN_UPLOAD') {
          message.info(data.status === 'CAN_TAKEOVER' ? '正在接管上传...' : '开始上传...');
          await handleUploadChunks(
            file,
            identifier,
            data,
            onSuccess,
            onError,
            onProgress
          );
          return;
        }
      } catch (error) {
        clearInterval(timer);
        delete pollingTimersRef.current[fileKey];

        console.error('轮询上传状态失败:', error);
        message.error('轮询上传状态失败');
        onError?.(error);
      }
    }, interval || 2000);

    pollingTimersRef.current[fileKey] = timer;
  };

  /**
   * 上传分片
   */
  const handleUploadChunks = async (
    file: File,
    identifier: string,
    verifyData: VerifyData,
    onSuccess: any,
    onError: any,
    onProgress: any
  ) => {
    const fileKey = getFileKey(file);

    const abortController = new AbortController();
    abortControllersRef.current[fileKey] = abortController;

    try {
      const {
        shouldUpload,
        uploadedChunks = [],
        uploadSessionId
      } = verifyData;

      if (uploadSessionId) {
        uploadSessionIdsRef.current[fileKey] = uploadSessionId;
      }

      if (!shouldUpload) {
        setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
        onProgress?.({ percent: 100 });

        message.success(`${file.name} 上传成功`);
        showUploadKnowledgeHint(file.name);
        onSuccess?.({ code: 200 });
        onUploadComplete?.();
        return;
      }

      const chunks = generateChunks(file);
      const chunksToUpload = filterUploadedChunks(chunks, uploadedChunks || []);

      const initialProgress = uploadedChunks.length
        ? Math.round((uploadedChunks.length / chunks.length) * 100)
        : 0;

      setUploadProgress(prev => ({ ...prev, [fileKey]: initialProgress }));
      onProgress?.({ percent: initialProgress });

      /**
       * 如果所有分片都已经存在，说明可能上次只差合并。
       * 这里直接调用 merge。
       */
      if (chunksToUpload.length === 0) {
        const mergeResponse = await mergeChunks({
          identifier,
          filename: file.name,
          totalChunks: chunks.length,
          parentId: currentFolderId,
          uploadSessionId: uploadSessionId || ''
        });

        if (mergeResponse.code === 200) {
          setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
          onProgress?.({ percent: 100 });

          message.success(`${file.name} 上传成功`);
          showUploadKnowledgeHint(file.name);
          onSuccess?.(mergeResponse);
          onUploadComplete?.();
          return;
        }

        throw new Error(mergeResponse.msg || '文件合并失败');
      }

      let uploadedSize = uploadedChunks.length * CHUNK_SIZE;

      const uploadTasks = chunksToUpload.map(({ chunk, chunkNumber, totalChunks }) => {
        return async () => {
          if (abortController.signal.aborted) {
            throw new Error('上传已取消');
          }

          const formData = new FormData();
          formData.append('file', chunk);
          formData.append('identifier', identifier);        // 文件 SHA-256
          formData.append('filename', file.name);
          formData.append('chunkNumber', String(chunkNumber));
          formData.append('totalChunks', String(totalChunks));
          formData.append('uploadSessionId', uploadSessionId || ''); // 上传会话 ID，必须传递

          await uploadChunk(formData, abortController.signal);

          if (abortController.signal.aborted) {
            throw new Error('上传已取消');
          }

          uploadedSize += chunk.size;

          const progress = Math.min(
            Math.round((uploadedSize / file.size) * 100),
            99
          );

          setUploadProgress(prev => ({ ...prev, [fileKey]: progress }));
          onProgress?.({ percent: progress });
        };
      });

      await runConcurrentTasks(uploadTasks, CONCURRENCY_LIMIT);

      if (abortController.signal.aborted) {
        throw new Error('上传已取消');
      }

      const mergeResponse = await mergeChunks({
        identifier,
        filename: file.name,
        totalChunks: chunks.length,
        parentId: currentFolderId,
        uploadSessionId: uploadSessionId || ''
      });

      if (abortController.signal.aborted) {
        throw new Error('上传已取消');
      }

      if (mergeResponse.code === 200) {
        setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
        onProgress?.({ percent: 100 });

        message.success(`${file.name} 上传成功`);
        showUploadKnowledgeHint(file.name);
        onSuccess?.(mergeResponse);
        onUploadComplete?.();
      } else {
        throw new Error(mergeResponse.msg || '文件合并失败');
      }
    } catch (error: any) {
      if (error?.message === '上传已取消') {
        message.info(`${file.name} 上传已取消`);
      } else {
        console.error('上传失败:', error);
        message.error(`${file.name} 上传失败`);
        onError?.(error);
      }
    } finally {
      delete abortControllersRef.current[fileKey];
      delete uploadSessionIdsRef.current[fileKey];

      setTimeout(() => {
        setUploadProgress(prev => {
          const next = { ...prev };
          delete next[fileKey];
          return next;
        });
      }, 2000);
    }
  };

  /**
   * 上传主流程
   */
  const handleChunkUpload = async (
    file: File,
    onSuccess: any,
    onError: any,
    onProgress: any
  ) => {
    const fileKey = getFileKey(file);

    try {
      const { verifyResponse, identifier, totalChunks } = await requestVerify(
        file,
        currentFolderId
      );

      if (verifyResponse.code !== 200 || !verifyResponse.data) {
        message.error(verifyResponse.msg || '预检失败');
        onError?.(new Error(verifyResponse.msg || '预检失败'));
        return;
      }

      const data = verifyResponse.data as VerifyData;

      switch (data.status) {
        case 'INSTANT_SUCCESS':
          setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
          onProgress?.({ percent: 100 });

          message.success('极速秒传成功');
          showUploadKnowledgeHint(file.name);
          onSuccess?.(verifyResponse);
          onUploadComplete?.();

          setTimeout(() => {
            setUploadProgress(prev => {
              const next = { ...prev };
              delete next[fileKey];
              return next;
            });
          }, 2000);
          break;

        case 'CAN_UPLOAD':
          await handleUploadChunks(
            file,
            identifier,
            data,
            onSuccess,
            onError,
            onProgress
          );
          break;

        case 'WAITING_UPLOAD':
          setUploadProgress(prev => ({ ...prev, [fileKey]: data.progress }));
          onProgress?.({ percent: data.progress });

          message.info('系统正在复用相同文件的上传进度');

          startPollingVerify(
            file,
            currentFolderId,
            identifier,
            totalChunks,
            data.pollInterval,
            onSuccess,
            onError,
            onProgress
          );
          break;

        case 'CAN_TAKEOVER':
          message.info('正在接管上传...');
          await handleUploadChunks(
            file,
            identifier,
            data,
            onSuccess,
            onError,
            onProgress
          );
          break;

        default:
          message.error('未知的上传状态');
          onError?.(new Error('未知的上传状态'));
      }
    } catch (error: any) {
      console.error('上传失败:', error);
      message.error(`${file.name} 上传失败`);
      onError?.(error);
    }
  };

  const props: UploadProps = {
    name: 'file',
    multiple: true,
    fileList,

    customRequest: options => {
      const { file, onSuccess, onError, onProgress } = options;

      if (typeof file === 'string') {
        return;
      }

      const fileObj = file as File;
      const fileKey = getFileKey(fileObj);

      handleChunkUpload(fileObj, onSuccess, onError, onProgress);

      return {
        abort: () => {
          cleanupFileTask(fileKey);
          message.info(`${fileObj.name} 上传已取消`);
        }
      };
    },

    onChange(info) {
      setFileList(info.fileList);

      const remainingFileKeys = info.fileList
        .map(item => item.originFileObj as File | undefined)
        .filter(Boolean)
        .map(file => getFileKey(file as File));

      /**
       * 用户从上传列表移除文件时，取消该文件对应任务。
       */
      Object.keys(abortControllersRef.current).forEach(fileKey => {
        if (!remainingFileKeys.includes(fileKey)) {
          cleanupFileTask(fileKey);
        }
      });

      Object.keys(pollingTimersRef.current).forEach(fileKey => {
        if (!remainingFileKeys.includes(fileKey)) {
          cleanupFileTask(fileKey);
        }
      });

      Object.keys(hashProgress).forEach(fileKey => {
        if (!remainingFileKeys.includes(fileKey)) {
          cleanupFileTask(fileKey);
        }
      });

      Object.keys(uploadProgress).forEach(fileKey => {
        if (!remainingFileKeys.includes(fileKey)) {
          cleanupFileTask(fileKey);
        }
      });
    }
  };

  const handleClose = () => {
    cleanupAllTasks();
    setFileList([]);
    onCancel();
  };

  return (
    <Modal
      title="上传文件"
      open={open}
      onCancel={handleClose}
      footer={null}
      width={600}
    >
      <Dragger {...props} style={{ marginTop: 16 }}>
        <p className="ant-upload-drag-icon">
          <InboxOutlined style={{ color: '#1890ff', fontSize: 48 }} />
        </p>
        <p className="ant-upload-text">点击或拖拽文件到此区域上传</p>
        <p className="ant-upload-hint">
          支持多文件上传、极速秒传、断点续传与共享上传进度
        </p>
      </Dragger>

      <div style={{ marginTop: 24 }}>
        {Object.entries(hashProgress).map(([key, percent]) => (
          <div key={`hash-${key}`} style={{ marginBottom: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: 4
              }}
            >
              <span style={{ color: '#fa8c16' }}>
                正在扫描文件指纹: {key.split('_')[0]}
              </span>
            </div>
            <Progress
              percent={percent}
              size="small"
              strokeColor="#fa8c16"
              status="active"
            />
          </div>
        ))}

        {Object.entries(uploadProgress).map(([key, percent]) => (
          <div key={`upload-${key}`} style={{ marginBottom: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: 4
              }}
            >
              <span style={{ color: '#1890ff' }}>
                {percent === 100 ? '上传完成: ' : '正在上传: '}
                {key.split('_')[0]}
              </span>
            </div>
            <Progress
              percent={percent}
              size="small"
              status={percent === 100 ? 'success' : 'active'}
            />
          </div>
        ))}
      </div>

      <div style={{ marginTop: 16, fontSize: 12, color: '#666' }}>
        <p>• 极速秒传技术，相同文件瞬间完成</p>
        <p>• 支持断点续传，网络中断后重新拖入可继续上传</p>
        <p>• 支持相同文件共享上传进度，避免重复传输</p>
        <p>• 上传过程中请勿关闭当前浏览器页面</p>
      </div>
    </Modal>
  );
};

export default UploadModal;