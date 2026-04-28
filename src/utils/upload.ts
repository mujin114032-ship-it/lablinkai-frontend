import SparkMD5 from 'spark-md5';

// 分片大小：5MB（必须≥5MB，否则MinIO拒绝合并）
export const CHUNK_SIZE = 20 * 1024 * 1024;

// 并发上传数
export const CONCURRENCY_LIMIT = 3;

/**
 * 计算文件的MD5指纹（用于文件唯一标识）
 * @param file 要计算MD5的文件
 * @param onProgress 进度回调函数
 * @returns Promise<string> 文件的MD5指纹
 */
export const calculateFileMD5 = (file: File, onProgress?: (progress: number) => void): Promise<string> => {
  return new Promise((resolve, reject) => {
    const spark = new SparkMD5.ArrayBuffer();
    const fileReader = new FileReader();
    let chunkIndex = 0;
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

    fileReader.onload = (e) => {
      if (e.target?.result) {
        spark.append(e.target.result as ArrayBuffer);
        chunkIndex++;
        
        // 计算进度并取整，避免出现很长的小数
        if (onProgress) {
          onProgress(Math.round((chunkIndex / totalChunks) * 100));
        }

        // 继续读取下一个分片
        if (chunkIndex < totalChunks) {
          readNextChunk();
        } else {
          // 计算完成
          const md5 = spark.end();
          resolve(md5);
        }
      }
    };

    fileReader.onerror = (error) => {
      reject(error);
    };

    const readNextChunk = () => {
      const start = chunkIndex * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const chunk = file.slice(start, end);
      fileReader.readAsArrayBuffer(chunk);
    };

    // 开始读取第一个分片
    readNextChunk();
  });
};

/**
 * 生成文件分片
 * @param file 要分片的文件
 * @returns 分片数组
 */
export const generateChunks = (file: File): { chunk: Blob; chunkNumber: number; totalChunks: number }[] => {
  const chunks: { chunk: Blob; chunkNumber: number; totalChunks: number }[] = [];
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, file.size);
    const chunk = file.slice(start, end);
    chunks.push({
      chunk,
      chunkNumber: i + 1, // 分片序号从1开始
      totalChunks
    });
  }

  return chunks;
};

/**
 * 并发控制器
 * @param tasks 任务数组
 * @param concurrency 并发数
 * @returns Promise 所有任务完成的Promise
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