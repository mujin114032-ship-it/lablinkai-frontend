import { createSHA256 } from 'hash-wasm';

// 分片大小：20MB（必须≥20MB，否则 MinIO Compose 可能拒绝合并）
export const CHUNK_SIZE = 20 * 1024 * 1024;

// 并发上传数
export const CONCURRENCY_LIMIT = 3;

/**
 * 计算文件的 SHA-256 指纹（用于文件唯一标识、秒传、去重和完整性复核）
 * 使用分片流式读取，避免大文件一次性加载到内存。
 *
 * @param file 要计算 SHA-256 的文件
 * @param onProgress 进度回调函数
 * @returns Promise<string> 文件的 SHA-256 指纹，64 位十六进制字符串
 */
export const calculateFileSHA256 = async (
  file: File,
  onProgress?: (progress: number) => void
): Promise<string> => {
  const sha256 = await createSHA256();

  sha256.init();

  let chunkIndex = 0;
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

  return new Promise((resolve, reject) => {
    const fileReader = new FileReader();

    fileReader.onload = (e) => {
      try {
        if (!e.target?.result) {
          reject(new Error('读取文件分片失败'));
          return;
        }

        const arrayBuffer = e.target.result as ArrayBuffer;

        // hash-wasm 支持增量 update，这里将当前分片写入 SHA-256 计算器
        sha256.update(new Uint8Array(arrayBuffer));

        chunkIndex++;

        if (onProgress) {
          onProgress(Math.round((chunkIndex / totalChunks) * 100));
        }

        if (chunkIndex < totalChunks) {
          readNextChunk();
        } else {
          const hash = sha256.digest('hex');
          resolve(hash);
        }
      } catch (error) {
        reject(error);
      }
    };

    fileReader.onerror = () => {
      reject(fileReader.error || new Error('文件读取失败'));
    };

    const readNextChunk = () => {
      const start = chunkIndex * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const chunk = file.slice(start, end);
      fileReader.readAsArrayBuffer(chunk);
    };

    readNextChunk();
  });
};

/**
 * 临时兼容旧代码。
 * 后续建议把所有 calculateFileMD5 的调用都改成 calculateFileSHA256。
 */
export const calculateFileMD5 = calculateFileSHA256;

/**
 * 生成文件分片
 * @param file 要分片的文件
 * @returns 分片数组
 */
export const generateChunks = (
  file: File
): { chunk: Blob; chunkNumber: number; totalChunks: number }[] => {
  const chunks: { chunk: Blob; chunkNumber: number; totalChunks: number }[] = [];
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, file.size);
    const chunk = file.slice(start, end);

    chunks.push({
      chunk,
      chunkNumber: i + 1,
      totalChunks
    });
  }

  return chunks;
};

/**
 * 并发控制器
 * @param tasks 任务数组
 * @param concurrency 并发数
 * @returns Promise 所有任务完成的 Promise
 */
export const runConcurrentTasks = async <T>(
  tasks: (() => Promise<T>)[],
  concurrency: number
): Promise<T[]> => {
  const results: T[] = [];
  let running = 0;
  let index = 0;

  return new Promise((resolve, reject) => {
    const runNext = async () => {
      if (index >= tasks.length && running === 0) {
        resolve(results);
        return;
      }

      while (running < concurrency && index < tasks.length) {
        running++;
        const taskIndex = index++;
        const task = tasks[taskIndex];

        try {
          const result = await task();
          results[taskIndex] = result;
        } catch (error) {
          reject(error);
          return;
        } finally {
          running--;
          runNext();
        }
      }
    };

    runNext();
  });
};

/**
 * 过滤已上传的分片
 * @param chunks 所有分片
 * @param uploadedChunks 已上传的分片序号
 * @returns 未上传的分片
 */
export const filterUploadedChunks = (
  chunks: { chunk: Blob; chunkNumber: number; totalChunks: number }[],
  uploadedChunks: number[]
): { chunk: Blob; chunkNumber: number; totalChunks: number }[] => {
  return chunks.filter(chunk => !uploadedChunks.includes(chunk.chunkNumber));
};

/**
 * 格式化文件大小
 * @param bytes 文件大小（字节）
 * @returns 格式化后的文件大小
 */
export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 B';

  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};