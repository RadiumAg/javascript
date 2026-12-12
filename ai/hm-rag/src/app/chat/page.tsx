'use client';

import { useRef, useState } from 'react';
import { Button, Card, Empty, Input, Space, Typography } from 'antd';
import { SendOutlined } from '@ant-design/icons';

type Message = {
  role: 'user' | 'placeholder';
  content: string;
};

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  async function handleSubmit() {
    const q = question.trim();
    if (!q || loading) return;

    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      const content = res.ok
        ? (data.message ?? '（无返回内容）')
        : (data.error ?? `请求失败 (HTTP ${res.status})`);
      setMessages((prev) => [...prev, { role: 'placeholder', content }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'placeholder', content: '请求失败: ' + (err as Error).message },
      ]);
    } finally {
      setLoading(false);
      requestAnimationFrame(() => {
        listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
      });
    }
  }

  return (
    <Card>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        知识库对话
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        问答链路待接入：下一步用 Chroma similaritySearch 召回片段，再交给
        chatModel 生成回答。目前提问会返回占位提示。
      </Typography.Paragraph>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <div className="messages" ref={listRef}>
          {messages.length === 0 ? (
            <Empty description="先到「上传」页导入文档，再回来提问" />
          ) : (
            messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                {m.content}
              </div>
            ))
          )}
        </div>
        <Space.Compact style={{ width: '100%' }}>
          <Input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onPressEnter={handleSubmit}
            placeholder="输入问题，回车发送…"
            disabled={loading}
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            loading={loading}
            onClick={handleSubmit}
          >
            发送
          </Button>
        </Space.Compact>
      </Space>
    </Card>
  );
}