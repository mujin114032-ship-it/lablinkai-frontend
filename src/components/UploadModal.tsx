import React, { useState } from 'react';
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

  // 分片上传与秒传方法
  const handleChunkUpload = async (file: File, onSuccess: any, onError: any, onProgress: any) => {
    // 使用“文件名+大小”作为唯一Key，防止用户同时传两个同名文件导致 UI 冲突
    const fileKey = `${file.name}_${file.size}`;
    
    try {
      // ================= 计算文件 MD5 =================
      setMd5Progress(prev => ({ ...prev, [fileKey]: 0 }));
      const identifier = await calculateFileMD5(file, (progress) => {
        setMd5Progress(prev => ({ ...prev, [fileKey]: progress }));
      });
      // 计算完成，清除 MD5 进度条
      setMd5Progress(prev => {
        const newProgress = { ...prev };
        delete newProgress[fileKey];
        return newProgress;
      });
      
      // ================= 极速预检 =================
      const verifyResponse = await verifyFile({
        identifier,
        filename: file.name,
        totalSize: file.size,
        parentId: currentFolderId // 🎯 修复：直接传 currentFolderId，如果它是 'root' 后端也能完美识别
      });
      
      if (verifyResponse.code === 200) {
        const { shouldUpload, uploadedChunks } = verifyResponse.data;
        
        if (!shouldUpload) {
          // 🚀 触发秒传！进度条瞬间拉满 100%
          setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
          message.success(`${file.name} 秒传成功！`);
          onSuccess?.(verifyResponse);
          onUploadComplete?.();
          return;
        }
        
        // ================= 生成文件分片 =================
        // MinIO 允许最后一块或唯一一块不足 5MB，所以几 KB 的小文件也能切成 1 块完美走通！
        const chunks = generateChunks(file);
        
        // ================= 过滤已上传的分片 (断点续传) =================
        const chunksToUpload = filterUploadedChunks(chunks, uploadedChunks || []);
        
        if (chunksToUpload.length === 0) {
          // 边界情况：所有分片都传完了，但是上次合并时断网了
          await mergeChunks({
            identifier,
            filename: file.name,
            totalChunks: chunks.length,
            parentId: currentFolderId
          });
          setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
          message.success(`${file.name} 上传成功`);
          onSuccess?.(verifyResponse);
          onUploadComplete?.();
          return;
        }
        
        // ================= 并发上传分片 =================
        // 初始化进度条 (如果有断点续传，进度条从断点处开始)
        setUploadProgress(prev => ({ ...prev, [fileKey]: uploadedChunks ? Math.round((uploadedChunks.length / chunks.length) * 100) : 0 }));
        let uploadedSize = (uploadedChunks?.length || 0) * CHUNK_SIZE; 
        
        const uploadTasks = chunksToUpload.map(({ chunk, chunkNumber, totalChunks }) => async () => {
          const formData = new FormData();
          formData.append('file', chunk);
          formData.append('identifier', identifier);
          formData.append('filename', file.name); // 🎯 修复：补上了丢失的 filename
          formData.append('chunkNumber', chunkNumber.toString());
          formData.append('totalChunks', totalChunks.toString());
          formData.append('parentId', currentFolderId);
          
          await uploadChunk(formData);
          
          // 增量更新进度
          uploadedSize += chunk.size;
          // Math.min 防止因为最后一块大小不一致导致进度突破 100%
          const progress = Math.min(Math.round((uploadedSize / file.size) * 100), 99); 
          setUploadProgress(prev => ({ ...prev, [fileKey]: progress }));
          onProgress({ percent: progress });
        });
        
        // 执行并发控制
        await runConcurrentTasks(uploadTasks, CONCURRENCY_LIMIT);
        
        // ================= 零拷贝合并分片 =================
        const mergeResponse = await mergeChunks({
          identifier,
          filename: file.name,
          totalChunks: chunks.length,
          parentId: currentFolderId
        });
        
        if (mergeResponse.code === 200) {
          setUploadProgress(prev => ({ ...prev, [fileKey]: 100 }));
          message.success(`${file.name} 上传成功`);
          onSuccess?.(mergeResponse);
          onUploadComplete?.();
        } else {
          throw new Error('文件合并失败');
        }
      }
    } catch (error: any) {
      console.error('上传失败:', error);
      message.error(`${file.name} 上传失败`);
      onError?.(error);
    } finally {
      // 延迟 2 秒清除进度条，让用户看到 100% 绿色的成功状态再消失
      setTimeout(() => {
        setUploadProgress(prev => {
          const newProgress = { ...prev };
          delete newProgress[fileKey];
          return newProgress;
        });
      }, 2000);
    }
  };

  const props: UploadProps = {
    name: 'file',
    multiple: true,
    fileList: fileList,
    customRequest: async (options) => {
      const { file, onSuccess, onError, onProgress } = options;
      if (typeof file === 'string') return;
      
      await handleChunkUpload(file as File, onSuccess, onError, onProgress);
    },
    onChange(info) {
      setFileList(info.fileList);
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
              <span>{percent.toFixed(0)}%</span>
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
              <span>{percent}%</span>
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