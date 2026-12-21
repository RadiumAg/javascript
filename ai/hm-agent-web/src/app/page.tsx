'use client';

import { useState } from 'react';
import { Avatar, Card, Flex } from 'antd';
import { RobotOutlined, UserOutlined } from '@ant-design/icons';
import { Bubble, Prompts, Sender, Welcome } from '@ant-design/x';
import type { BubbleItemType, BubbleListProps } from '@ant-design/x';
import XMarkdown from '@ant-design/x-markdown';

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
    label: '杭州今天适合用扫地机器人吗？',
    description: '查天气并结合保养知识回答',
  },
  {
    key: '2',
    label: '滚刷、HEPA 滤网、拖布怎么保养？',
    description: '检索知识库回答',
  },
  {
    key: '3',
    label: '帮我生成 2025-01 的使用报告',
    description: '走报告生成流程（Agent 自动切换提示词）',
  },
];

export default function ChatPage() {
  const [messages, setMessages] = useState<BubbleItemType[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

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
        body: JSON.stringify({ question }),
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
      patchAi({
        content: content || '（无返回内容）',
        loading: false,
        status: 'success',
      });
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
      title="hm-agent 智能客服"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh - 144px)',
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
            icon={<RobotOutlined style={{ fontSize: 44, color: '#1677ff' }} />}
            title="你好，我是 hm-agent 扫地机器人智能客服"
            description="我会先思考再决定调用哪个工具：知识库检索（RAG）、天气、位置、使用记录等；也可以让我生成一份使用报告。"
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
