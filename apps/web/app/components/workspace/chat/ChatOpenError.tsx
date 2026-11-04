"use client";
import React from 'react';

/** Why a "Message …" button could not open the chat. */
export default function ChatOpenError({ lang, failed, hidden }: { lang: 'VN' | 'EN'; failed: boolean; hidden: boolean }) {
  if (!failed) return null;
  const vn = lang === 'VN';
  return (
    <p role="alert" className="text-xs text-rose-600">
      {hidden
        ? (vn ? 'Job này ẩn danh hoặc bảo mật nên khách hàng chưa công khai danh tính. Khách hàng sẽ nhắn cho bạn trước.' : 'This job is anonymous or confidential, so the client is not revealed yet. The client will message you first.')
        : (vn ? 'Không mở được cuộc trò chuyện. Vui lòng thử lại.' : 'Could not open the chat. Please try again.')}
    </p>
  );
}
