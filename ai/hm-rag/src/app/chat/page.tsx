'use client';

import { useEffect, useRef, useState } from 'react';
import { Avatar, Button, Card, Flex, message, Modal } from 'antd';
import { PlusOutlined, RobotOutlined, UserOutlined } from '@ant-design/icons';
import {
  Bubble,
  Conversations,
  Prompts,
  Sender,
  Welcome,
} from '@ant-design/x';
import type { BubbleItemType, BubbleListProps } from '@ant-design/x';
import XMarkdown from '@ant-design/x-markdown';

interface SessionItem {
  sessionId: string;
  title: string;
  updatedAt: number;
}

const roles: BubbleListProps['role'] = {
  ai: {
    placement: 'start',
    variant: 'outlined',
    avatar: <Avatar icon={<RobotOutlined />} style={{ background: '#1677ff' }} />,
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

function toBubbleItems(messages: { role: 'user' | 'ai'; content: string }[]) {
  return messages.map((m, i) => ({
    key: `hist-${i}`,
    role: m.role,
    content: m.content,
    status: 'success' as const,
  }));
}

export default function ChatPage() {
  const [sessionId, setSessionId] = useState('');
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [messages, setMessages] = useState<BubbleItemType[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const loadSeqRef = useRef(0);

  async function loadHistory(sid: string) {
    const seq = ++loadSeqRef.current;
    setHistoryLoaded(false);
    try {
      const res = await fetch(`/api/chat?sessionId=${encodeURIComponent(sid)}`);
      const data = await res.json().catch(() => ({}));
      if (seq !== loadSeqRef.current) {
        return;
      }
      setMessages(Array.isArray(data.messages) ? toBubbleItems(data.messages) : []);
    } catch {
      if (seq === loadSeqRef.current) {
        setMessages([]);
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setHistoryLoaded(true);
      }
    }
  }

  async function loadSessions() {
    try {
      const res = await fetch('/api/sessions');
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.sessions)) {
        setSessions(data.sessions);
      }
    } catch {
      // 会话列表拉取失败不影响对话
    }
  }

  // 挂载时恢复 sessionStorage 里的会话，并拉历史与会话列表
  useEffect(() => {
    const sid = readSessionId();
    setSessionId(sid);
    loadHistory(sid);
    loadSessions();
  }, []);

  function startNewSession() {
    const id = crypto.randomUUID();
    sessionStorage.setItem('hm-rag-session-id', id);
    loadSeqRef.current += 1; // 让进行中的历史请求作废
    setSessionId(id);
    setMessages([]);
    setHistoryLoaded(true);
  }

  function switchSession(id: string) {
    if (id === sessionId) {
      return;
    }
    sessionStorage.setItem('hm-rag-session-id', id);
    setSessionId(id);
    loadHistory(id);
  }

  function confirmDelete(id: string) {
    const target = sessions.find((s) => s.sessionId === id);
    Modal.confirm({
      title: '删除会话',
      content: `确定删除「${target?.title ?? id}」吗？删除后不可恢复。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        const res = await fetch(
          `/api/sessions?sessionId=${encodeURIComponent(id)}`,
          { method: 'DELETE' },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          message.error(data.error ?? `删除失败 (HTTP ${res.status})`);
          return;
        }
        // 删的是当前会话，就换到一个全新的空会话
        if (id === sessionId) {
          startNewSession();
        }
        await loadSessions();
      },
    });
  }

  async function handleSend(raw?: string) {
    const question = (raw ?? input).trim();
    if (!question || loading || !sessionId) {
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
        body: JSON.stringify({ question, sessionId }),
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
      loadSessions();
    }
  }

  return (
    <Flex gap={12} style={{ height: 'calc(100vh - 144px)' }}>
      <Card
        style={{
          width: 240,
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
        styles={{
          body: {
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            minHeight: 0,
            padding: 12,
          },
        }}
      >
        <Button
          type="primary"
          block
          icon={<PlusOutlined />}
          onClick={startNewSession}
        >
          新建会话
        </Button>
        <Conversations
          items={sessions.map((s) => ({ key: s.sessionId, label: s.title }))}
          activeKey={sessionId}
          onActiveChange={(key) => switchSession(String(key))}
          menu={(conversation) => ({
            items: [{ key: 'delete', label: '删除', danger: true }],
            onClick: ({ key, domEvent }) => {
              domEvent.stopPropagation();
              if (key === 'delete') {
                confirmDelete(String(conversation.key));
              }
            },
          })}
          style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}
        />
      </Card>
      <Card
        title="知识库对话"
        style={{
          flex: 1,
          minWidth: 0,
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
    </Flex>
  );
}
