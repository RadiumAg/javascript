'use client';

import { Layout, Typography } from 'antd';

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Layout.Header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
          paddingInline: 32,
        }}
      >
        <Typography.Text strong style={{ fontSize: 16, color: '#1677ff' }}>
          hm-agent
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
          扫地机器人智能客服 · ReAct Agent + RAG
        </Typography.Text>
      </Layout.Header>
      <Layout.Content>
        <main className="container">{children}</main>
      </Layout.Content>
    </Layout>
  );
}
