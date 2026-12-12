'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Space,
  Typography,
  Upload,
  type UploadFile,
} from 'antd';
import { InboxOutlined } from '@ant-design/icons';

const { Dragger } = Upload;

export default function UploadPage() {
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [status, setStatus] = useState('');
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    const raw = fileList[0]?.originFileObj;
    if (!raw) return;
    setLoading(true);
    setStatus('');
    setIsError(false);

    const form = new FormData();
    form.append('file', raw);
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        setIsError(true);
        setStatus(data.error ?? `上传失败 (HTTP ${res.status})`);
      } else {
        setStatus(data.message);
      }
    } catch (err) {
      setIsError(true);
      setStatus('请求失败: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        上传知识文档
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        支持文本 / Markdown 文件。内容会按 1000 字符切块、向量化后写入
        Chroma（相同内容 + 文件名会按 MD5 去重跳过）。
      </Typography.Paragraph>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Dragger
          accept=".md,.txt,.markdown,text/plain,text/markdown"
          maxCount={1}
          fileList={fileList}
          beforeUpload={() => false}
          onChange={(info) => setFileList(info.fileList)}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">点击或拖拽文件到此区域</p>
          <p className="ant-upload-hint">仅支持单个 .md / .txt 文件</p>
        </Dragger>
        <Button
          type="primary"
          loading={loading}
          disabled={fileList.length === 0}
          onClick={handleSubmit}
        >
          上传并入库
        </Button>
        {status && (
          <Alert
            type={isError ? 'error' : 'success'}
            message={status}
            showIcon
          />
        )}
      </Space>
    </Card>
  );
}
