import React, { useState, useRef } from 'react';
import { Modal, Upload, message, Progress } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import type { UploadFile, UploadProps } from 'antd/es/upload/interface';
import { verifyFile, uploadChunk, mergeChunks } from '../api/file';
import { calculateFileMD5, generateChunks, runConcurrentTasks, filterUploadedChunks, CHUNK_SIZE, CONCURRENCY_LIMIT } from '../utils/upload';

const { Dragger } = Upload;

interface UploadModalProps {
  open: boolean;
  onCancel: () => void;
  currentFolderId: string; // 当前上传到的文件夹ID
  onUploadComplete?: () => void; // 上传完成后的回调
}

const UploadModal: React.FC<UploadModalProps> = ({ open, onCancel, currentFolderId, onUploadComplete }) => {
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  // 记录每个文件的上传进度
  const [uploadProgress, setUploadProgress] = useState<{ [key: string]: number }>({});
  // 记录每个文件的 MD5 计算进度
  const [md5Progress, setMd5Progress] = useState<{ [key: string]: number }>({});
  
  // 用于存储取消上传的控制器
  const abortControllersRef = useRef<{ [key: string]: AbortController }>({});

  // 用于存储轮询计时器
  const pollingTimersRef = useRef<{ [key: string]: number }>({});
  
  // 用于存储上传会话ID
  const uploadSessionIdsRef = useRef<{ [key: string]: string }>({});
  
  // 发送预检请求
  const requestVerify = async (file: File, parentId: string) => {
    const fileKey = `${file.name}_${file.size}`;
    
    // 计算文件 MD5
    setMd5Progress(prev => ({ ...prev, [fileKey]: 0 }));
    const identifier = await calculateFileMD5(file, (progress) => {
      setMd5Progress(prev => ({ ...prev, [fileKey]: progress }));
    });
    
    // 计算分片信息
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    
    // 发送预检请求
    const verifyResponse = await verifyFile({
      identifier,
      filename: file.name,
      totalSize: file.size,
      chunkSize: CHUNK_SIZE,
      totalChunks: totalChunks,
      parentId: parentId
    });
    
    // 计算完成，清除 MD5 进度条
    setMd5Progress(prev => {
      const newProgress = { ...prev };
      delete newProgress[fileKey];
      return newProgress;
    });
    
    return { verifyResponse, identifier, totalChunks };
  };
  
  // 开始轮询
  const startPollingVerify = (file: File, parentId: string, interval: number, onSuccess: any, onError: any, onProgress: any) => {
    const fileKey = `${file.name}_${file.size}`;
    
    const timer = setInterval(async () => {
      try {
        const { verifyResponse } = await requestVerify(file, parentId);
        
        if (verifyResponse.code === 200) {
            const data = verifyResponse.data;
            
            if (data.status === 'WAITING_UPLOAD') {
              // 更新进度
              setUploadProgress(prev => ({ ...prev, [fileKey]: data.progress }));
              onProgress({ percent: data.progress });
              return;
            }
            
            // 清除轮询
            clearInterval(timer);
            delete pollingTimersRef.current[fileKey];
            
            if (data.status === 'INSTANT_SUCCESS') {
              // 秒传成功
              setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
              message.success('文件已保存到你的网盘');
              onSuccess?.(verifyResponse);
              onUploadComplete?.();
            } else if (data.status === 'CAN_TAKEOVER') {
              // 接管上传
              message.info('正在接管上传...');
              await handleUploadChunks(file, data, onSuccess, onError, onProgress);
            }
          } else {
            // 清除轮询
            clearInterval(timer);
            delete pollingTimersRef.current[fileKey];
            
            message.error('预检失败');
            onError?.(new Error('预检失败'));
          }
      } catch (error) {
        // 清除轮询
        clearInterval(timer);
        delete pollingTimersRef.current[fileKey];
        
        console.error('轮询失败:', error);
        onError?.(error);
      }
    }, interval);
    
    pollingTimersRef.current[fileKey] = timer;
  };
  
  // 上传分片
  const handleUploadChunks = async (file: File, verifyData: any, onSuccess: any, onError: any, onProgress: any) => {
    const fileKey = `${file.name}_${file.size}`;
    
    // 创建取消控制器
    const abortController = new AbortController();
    abortControllersRef.current[fileKey] = abortController;
    
    try {
      const { shouldUpload, uploadedChunks, uploadSessionId, totalChunks } = verifyData;
      
      // 保存上传会话ID
      if (uploadSessionId) {
        uploadSessionIdsRef.current[fileKey] = uploadSessionId;
      }
      
      if (!shouldUpload) {
        // 不需要上传，直接完成
        setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
        message.success(`${file.name} 上传成功！`);
        onSuccess?.({ code: 200 });
        onUploadComplete?.();
        return;
      }
      
      // 生成文件分片
      const chunks = generateChunks(file);
      
      // 过滤已上传的分片 (断点续传)
      const chunksToUpload = filterUploadedChunks(chunks, uploadedChunks || []);
      
      if (chunksToUpload.length === 0) {
        // 边界情况：所有分片都传完了，但是上次合并时断网了
        await mergeChunks({
          identifier: uploadSessionIdsRef.current[fileKey] || '',
          filename: file.name,
          totalChunks: chunks.length,
          parentId: currentFolderId
        });
        setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
        message.success(`${file.name} 上传成功`);
        onSuccess?.({ code: 200 });
        onUploadComplete?.();
        return;
      }
      
      // 初始化进度条 (如果有断点续传，进度条从断点处开始)
      const initialProgress = uploadedChunks ? Math.round((uploadedChunks.length / chunks.length) * 100) : 0;
      setUploadProgress(prev => ({ ...prev, [fileKey]: initialProgress }));
      let uploadedSize = (uploadedChunks?.length || 0) * CHUNK_SIZE; 
      
      const uploadTasks = chunksToUpload.map(({ chunk, chunkNumber, totalChunks }) => async () => {
        // 检查是否已取消
        if (abortController.signal.aborted) {
          throw new Error('上传已取消');
        }
        
        const formData = new FormData();
        formData.append('file', chunk);
        formData.append('identifier', uploadSessionIdsRef.current[fileKey] || '');
        formData.append('filename', file.name);
        formData.append('chunkNumber', chunkNumber.toString());
        formData.append('totalChunks', totalChunks.toString());
        formData.append('parentId', currentFolderId);
        
        await uploadChunk(formData);
        
        // 检查是否已取消
        if (abortController.signal.aborted) {
          throw new Error('上传已取消');
        }
        
        // 增量更新进度
        uploadedSize += chunk.size;
        // Math.min 防止因为最后一块大小不一致导致进度突破 100%
        const progress = Math.min(Math.round((uploadedSize / file.size) * 100), 99); 
        setUploadProgress(prev => ({ ...prev, [fileKey]: progress }));
        onProgress({ percent: progress });
      });
      
      // 执行并发控制
      await runConcurrentTasks(uploadTasks, CONCURRENCY_LIMIT);
      
      // 检查是否已取消
      if (abortController.signal.aborted) {
        throw new Error('上传已取消');
      }
      
      // 零拷贝合并分片
      const mergeResponse = await mergeChunks({
        identifier: uploadSessionIdsRef.current[fileKey] || '',
        filename: file.name,
        totalChunks: chunks.length,
        parentId: currentFolderId
      });
      
      // 检查是否已取消
      if (abortController.signal.aborted) {
        throw new Error('上传已取消');
      }
      
      if (mergeResponse.code === 200) {
        setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
        message.success(`${file.name} 上传成功`);
        onSuccess?.(mergeResponse);
        onUploadComplete?.();
      } else {
        throw new Error('文件合并失败');
      }
    } catch (error: any) {
      // 忽略取消错误，不显示错误消息
      if (error.message !== '上传已取消') {
        console.error('上传失败:', error);
        message.error(`${file.name} 上传失败`);
        onError?.(error);
      }
    } finally {
      // 清理取消控制器
      delete abortControllersRef.current[fileKey];
      
      // 清除进度条
      setTimeout(() => {
        setUploadProgress(prev => {
          const newProgress = { ...prev };
          delete newProgress[fileKey];
          return newProgress;
        });
      }, 2000);
    }
  };
  
  // 分片上传与秒传方法
  const handleChunkUpload = async (file: File, onSuccess: any, onError: any, onProgress: any) => {
    const fileKey = `${file.name}_${file.size}`;
    
    try {
      // 发送预检请求
      const { verifyResponse, identifier, totalChunks } = await requestVerify(file, currentFolderId);
      
      if (verifyResponse.code === 200) {
        const data = verifyResponse.data;
        
        switch (data.status) {
          case 'INSTANT_SUCCESS':
            // 秒传成功
            setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
            message.success('极速秒传成功');
            onSuccess?.(verifyResponse);
            onUploadComplete?.();
            break;
            
          case 'CAN_UPLOAD':
            // 开始上传
            await handleUploadChunks(file, data, onSuccess, onError, onProgress);
            break;
            
          case 'WAITING_UPLOAD':
            // 进入等待态，开始轮询
            setUploadProgress(prev => ({ ...prev, [fileKey]: data.progress }));
            onProgress({ percent: data.progress });
            message.info('系统正在复用相同文件的上传进度');
            startPollingVerify(file, currentFolderId, data.pollInterval, onSuccess, onError, onProgress);
            break;
            
          case 'CAN_TAKEOVER':
            // 接管上传
            await handleUploadChunks(file, data, onSuccess, onError, onProgress);
            break;
            
          default:
            message.error('未知的上传状态');
            onError?.(new Error('未知的上传状态'));
        }
      } else {
        message.error('预检失败');
        onError?.(new Error('预检失败'));
      }
    } catch (error: any) {
      console.error('上传失败:', error);
      message.error(`${file.name} 上传失败`);
      onError?.(error);
    } finally {
      // 清理轮询计时器
      if (pollingTimersRef.current[fileKey]) {
        clearInterval(pollingTimersRef.current[fileKey]);
        delete pollingTimersRef.current[fileKey];
      }
      
      // 清理上传会话ID
      delete uploadSessionIdsRef.current[fileKey];
    }
  };

  const props: UploadProps = {
    name: 'file',
    multiple: true,
    fileList: fileList,
    customRequest: (options) => {
      const { file, onSuccess, onError, onProgress } = options;
      if (typeof file === 'string') return;
      
      // 确保file是File类型
      const fileObj = file as File;
      const fileKey = `${fileObj.name}_${fileObj.size}`;
      
      // 开始上传
      handleChunkUpload(fileObj, onSuccess, onError, onProgress);
      
      // 返回包含abort方法的对象，用于取消上传
      return {
        abort: () => {
          // 取消上传
          const abortController = abortControllersRef.current[fileKey];
          if (abortController) {
            abortController.abort();
            message.info(`${fileObj.name} 上传已取消`);
          }
          
          // 清除轮询
          if (pollingTimersRef.current[fileKey]) {
            clearInterval(pollingTimersRef.current[fileKey]);
            delete pollingTimersRef.current[fileKey];
          }
          
          // 清理上传会话ID
          delete uploadSessionIdsRef.current[fileKey];
        }
      };
    },
    onChange(info) {
      setFileList(info.fileList);
      
      // 处理文件被移除的情况，清除对应的进度状态
      const remainingFiles = info.fileList.map(file => `${file.name}_${file.size}`);
      
      // 取消已移除文件的上传并清除进度
      Object.keys(abortControllersRef.current).forEach(key => {
        if (!remainingFiles.includes(key)) {
          const abortController = abortControllersRef.current[key];
          if (abortController) {
            abortController.abort();
            delete abortControllersRef.current[key];
          }
        }
      });
      
      // 清除已移除文件的轮询
      Object.keys(pollingTimersRef.current).forEach(key => {
        if (!remainingFiles.includes(key)) {
          clearInterval(pollingTimersRef.current[key]);
          delete pollingTimersRef.current[key];
        }
      });
      
      // 清理已移除文件的上传会话ID
      Object.keys(uploadSessionIdsRef.current).forEach(key => {
        if (!remainingFiles.includes(key)) {
          delete uploadSessionIdsRef.current[key];
        }
      });
      
      // 清除已移除文件的MD5进度
      setMd5Progress(prev => {
        const newProgress = { ...prev };
        Object.keys(newProgress).forEach(key => {
          if (!remainingFiles.includes(key)) {
            delete newProgress[key];
          }
        });
        return newProgress;
      });
      
      // 清除已移除文件的上传进度
      setUploadProgress(prev => {
        const newProgress = { ...prev };
        Object.keys(newProgress).forEach(key => {
          if (!remainingFiles.includes(key)) {
            delete newProgress[key];
          }
        });
        return newProgress;
      });
    },
  };

  const handleClose = () => {
    setFileList([]);
    onCancel();
  };

  return (
    <Modal
      title="上传文件"
      open={open}
      onCancel={handleClose}
      footer={null} // 隐藏底部确认按钮，依赖组件自动上传
      width={600}
    >
      <Dragger {...props} style={{ marginTop: 16 }}>
        <p className="ant-upload-drag-icon">
          <InboxOutlined style={{ color: '#1890ff', fontSize: 48 }} />
        </p>
        <p className="ant-upload-text">点击或拖拽文件到此区域上传</p>
        <p className="ant-upload-hint">支持多文件并发上传、极速秒传、断点续传</p>
      </Dragger>
      
      {/* 动态渲染所有任务的进度条，支持多文件并发显示 */}
      <div style={{ marginTop: 24 }}>
        {/* 渲染扫描 MD5 的进度 */}
        {Object.entries(md5Progress).map(([key, percent]) => (
          <div key={`md5-${key}`} style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ color: '#fa8c16' }}>正在扫描文件指纹: {key.split('_')[0]}</span>
            </div>
            <Progress percent={percent} size="small" strokeColor="#fa8c16" status="active" />
          </div>
        ))}

        {/* 渲染真实的上传进度 */}
        {Object.entries(uploadProgress).map(([key, percent]) => (
          <div key={`upload-${key}`} style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ color: '#1890ff' }}>
                {percent === 100 ? '上传完成: ' : '正在上传: '} 
                {key.split('_')[0]}
              </span>
            </div>
            <Progress percent={percent} size="small" status={percent === 100 ? 'success' : 'active'} />
          </div>
        ))}
      </div>
      
      <div style={{ marginTop: 16, fontSize: 12, color: '#666' }}>
        <p>• 极速秒传技术，相同文件瞬间完成</p>
        <p>• 支持断点续传，网络中断后重新拖入可继续上传</p>
        <p>• 上传过程中请勿关闭当前浏览器页面</p>
      </div>
    </Modal>
  );
};

export default UploadModal;