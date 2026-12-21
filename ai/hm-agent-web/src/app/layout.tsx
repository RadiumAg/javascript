import type { Metadata } from 'next';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import AppShell from './app-shell';
import './globals.css';

export const metadata: Metadata = {
  title: 'hm-agent 智能客服',
  description: '基于 LangChain Agent + RAG 知识库的扫地机器人智能客服',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>
        <AntdRegistry>
          <AppShell>{children}</AppShell>
        </AntdRegistry>
      </body>
    </html>
  );
}
