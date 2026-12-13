'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Layout, Menu, Typography } from 'antd';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Layout.Header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 32,
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
          paddingInline: 32,
        }}
      >
        <Typography.Text strong style={{ fontSize: 16, color: '#1677ff' }}>
          hm-rag
        </Typography.Text>
        <Menu
          mode="horizontal"
          style={{ flex: 1, minWidth: 0, borderBottom: 'none' }}
          items={[
            { key: 'upload', label: <Link href="/">上传</Link> },
            { key: 'chat', label: <Link href="/chat">对话</Link> },
          ]}
        />
      </Layout.Header>
      <Layout.Content>
        <main className={pathname === '/chat' ? 'container container-wide' : 'container'}>
          {children}
        </main>
      </Layout.Content>
    </Layout>
  );
}
