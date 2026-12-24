import { Suspense } from 'react';
import type { Metadata } from 'next';
import { WebChat } from './WebChat';

export const metadata: Metadata = {
  title: 'محادثة المتجر',
  robots: { index: false, follow: false },
};

async function Chat({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <WebChat slug={slug} />;
}

export default function WebChatPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<div className="fixed inset-0 z-[100] bg-[#0B0F17]" />}>
      <Chat params={params} />
    </Suspense>
  );
}
