'use client';

import { useEffect, useRef, useState } from 'react';
import { Avatar, Card, Flex } from 'antd';
import { RobotOutlined, UserOutlined } from '@ant-design/icons';
import { Bubble, Prompts, Sender, Welcome } from '@ant-design/x';
import type { BubbleItemType, BubbleListProps } from '@ant-design/x';
import XMarkdown from '@ant-design/x-markdown';

const roles: BubbleListProps['role'] = {
  ai: {
    placement: 'start',
    variant: 'outlined',
    avatar: (
      <Avatar icon={<RobotOutlined />} style={{ background: '#1677ff' }} />
    ),
    // info.status 为 loading/updating 时按流式渲染，结束或出错时一次性渲染
    contentRender: (content, info) => (
      <XMarkdown
        content={String(content ?? '')}
        streaming={info.status === 'loading' || info.status === 'updating'}
        openLinksInNewTab
      />
    ),
  },
  user: {
    placement: 'end',
    avatar: (
      <Avatar icon={<UserOutlined />} style={{ background: '#52c41a' }} />
    ),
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
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const sessionIdRef = useRef('');

  function sessionId() {
    if (!sessionIdRef.current) {
      sessionIdRef.current = readSessionId();
    }
    return sessionIdRef.current;
  }

  // 挂载时按 sessionId 拉文件历史，刷新后恢复整段对话
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(
          `/api/chat?sessionId=${encodeURIComponent(sessionId())}`,
        );
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && Array.isArray(data.messages)) {
          setMessages(
            data.messages.map(
              (m: { role: 'user' | 'ai'; content: string }, i: number) => ({
                key: `hist-${i}`,
                role: m.role,
                content: m.content,
                status: 'success',
              }),
            ),
          );
        }
      } catch {
        // 拉取失败就保持空会话
      } finally {
        if (!cancelled) {
          setHistoryLoaded(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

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

    const patchAi = (patch: Partial<BubbleItemType>) =>
      setMessages((prev) =>
        prev.map((m) => (m.key === aiKey ? { ...m, ...patch } : m)),
      );

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, sessionId: sessionId() }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        patchAi({
          content: data.error ?? `请求失败 (HTTP ${res.status})`,
          loading: false,
          status: 'error',
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let content = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        content += decoder.decode(value, { stream: true });
        // 首块到达后关掉 loading 骨架，之后按流式渲染 Markdown
        patchAi({ content, loading: false, status: 'updating' });
      }

      content += decoder.decode();
      patchAi({ content: content || '（无返回内容）', loading: false, status: 'success' });
    } catch (err) {
      patchAi({
        content: '请求失败: ' + (err as Error).message,
        loading: false,
        status: 'error',
      });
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
      {messages.length === 0 && historyLoaded ? (
        <Flex
          vertical
          align="center"
          justify="center"
          gap={24}
          style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}
        >
          <Welcome
            variant="borderless"
            icon={<RobotOutlined style={{ fontSize: 44, color: '#1677ff' }} />}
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
      ) : messages.length > 0 ? (
        <Bubble.List
          autoScroll
          items={messages}
          role={roles}
          style={{ flex: 1, minHeight: 0 }}
        />
      ) : null}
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
