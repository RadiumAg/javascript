'use client';

import { useRef, useState } from 'react';
import { Avatar, Card, Flex } from 'antd';
import { RobotOutlined, UserOutlined } from '@ant-design/icons';
import { Bubble, Prompts, Sender, Welcome } from '@ant-design/x';
import type { BubbleItemType, BubbleListProps } from '@ant-design/x';

const roles: BubbleListProps['role'] = {
  ai: {
    placement: 'start',
    variant: 'outlined',
    avatar: <Avatar icon={<RobotOutlined />} style={{ background: '#1677ff' }} />,
  },
  user: {
    placement: 'end',
    avatar: <Avatar icon={<UserOutlined />} style={{ background: '#52c41a' }} />,
  },
};

const welcomePrompts = [
  {
    key: '1',
    label: '这个知识库里有哪些内容？',
    description: '先看看已入库的资料主题',
  },
  {
    key: '2',
    label: '帮我总结一下知识库的核心要点',
    description: '快速了解资料梗概',
  },
];

// sessionId 存在 sessionStorage，刷新页面仍延续同一段文件历史
function readSessionId() {
  const saved = sessionStorage.getItem('hm-rag-session-id');
  if (saved) {
    return saved;
  }

  const id = crypto.randomUUID();
  sessionStorage.setItem('hm-rag-session-id', id);
  return id;
}

export default function ChatPage() {
  const [messages, setMessages] = useState<BubbleItemType[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const sessionIdRef = useRef('');

  function sessionId() {
    if (!sessionIdRef.current) {
      sessionIdRef.current = readSessionId();
    }
    return sessionIdRef.current;
  }

  async function handleSend(raw?: string) {
    const question = (raw ?? input).trim();
    if (!question || loading) {
      return;
    }

    const stamp = Date.now();
    const userKey = `user-${stamp}`;
    const aiKey = `ai-${stamp}`;

    setInput('');
    setLoading(true);
    setMessages((prev) => [
      ...prev,
      { key: userKey, role: 'user', content: question },
      { key: aiKey, role: 'ai', content: '', loading: true },
    ]);

    const settle = (content: string) =>
      setMessages((prev) =>
        prev.map((m) =>
          m.key === aiKey ? { ...m, content, loading: false } : m,
        ),
      );

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, sessionId: sessionId() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        settle(data.error ?? `请求失败 (HTTP ${res.status})`);
      } else {
        settle(data.answer ?? data.message ?? '（无返回内容）');
      }
    } catch (err) {
      settle('请求失败: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card
      title="知识库对话"
      style={{
        height: 'calc(100vh - 144px)',
        display: 'flex',
        flexDirection: 'column',
      }}
      styles={{
        body: {
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          gap: 12,
        },
      }}
    >
      {messages.length === 0 ? (
        <Flex
          vertical
          align="center"
          justify="center"
          gap={24}
          style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}
        >
          <Welcome
            variant="borderless"
            icon={
              <RobotOutlined style={{ fontSize: 44, color: '#1677ff' }} />
            }
            title="你好，我是 hm-rag 知识库助手"
            description="先到「上传」页导入文档，再回来提问；回答将基于 Chroma 召回的资料生成。"
          />
          <Prompts
            vertical
            title="你可以这样问"
            items={welcomePrompts}
            onItemClick={({ data }) => handleSend(String(data.label))}
          />
        </Flex>
      ) : (
        <Bubble.List
          autoScroll
          items={messages}
          role={roles}
          style={{ flex: 1, minHeight: 0 }}
        />
      )}
      <Sender
        value={input}
        onChange={(value) => setInput(value)}
        onSubmit={(value) => handleSend(value)}
        loading={loading}
        placeholder="输入问题，Enter 发送，Shift + Enter 换行"
        autoSize={{ minRows: 1, maxRows: 5 }}
      />
    </Card>
  );
}
