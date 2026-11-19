"use client";

import React, { useState } from 'react';
import { errorMessage } from '@/lib/api';
import { DELETED_DATA, RETAINED_DATA } from '@/lib/legal';
import { logout, requestAccountDeletion } from '@/lib/session';

// The account's email, or the username of a wallet-only account: what the server compares.
export default function DeleteAccountPanel({ lang, confirmValue }: { lang: 'VN' | 'EN'; confirmValue: string }) {
  const vn = lang === 'VN';
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [purgeAt, setPurgeAt] = useState('');
  const matches = typed.trim().toLowerCase() === confirmValue.toLowerCase();

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const date = await requestAccountDeletion(typed);
      setPurgeAt(date);
      await logout();
    } catch (err) {
      setError(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const shell = 'bg-white dark:bg-[#121824] border border-border-primary/60 rounded-3xl p-6 sm:p-8 max-w-3xl';
  if (purgeAt) {
    return (
      <section className={shell} role="status">
        <h3 className="text-xl font-extrabold text-text-primary font-heading">
          {vn ? 'Đã nhận yêu cầu xoá tài khoản' : 'Account deletion requested'}
        </h3>
        <p className="mt-2 text-sm text-text-muted">
          {vn ? 'Dữ liệu cá nhân dự kiến được xoá vào ' : 'Personal data is scheduled for deletion on '}
          {new Date(purgeAt).toLocaleDateString(vn ? 'vi-VN' : 'en-GB')}.
        </p>
        <button
          type="button"
          onClick={() => window.location.assign('/')}
          className="mt-5 h-10 px-4 rounded-xl text-sm font-bold bg-brand-cobalt text-white"
        >
          {vn ? 'Về trang chủ' : 'Go to home'}
        </button>
      </section>
    );
  }

  return (
    <section className={shell}>
      <h3 className="text-xl font-extrabold text-text-primary font-heading">{vn ? 'Xoá tài khoản' : 'Delete account'}</h3>
      <h4 className="mt-5 text-sm font-bold text-text-primary">{vn ? 'Dữ liệu sẽ bị xoá' : 'What is deleted'}</h4>
      <ul className="mt-2 list-disc pl-5 space-y-1 text-sm text-text-muted">
        {DELETED_DATA.map((item) => <li key={item}>{item}</li>)}
      </ul>
      <h4 className="mt-5 text-sm font-bold text-text-primary">{vn ? 'Dữ liệu được giữ lại' : 'What is kept'}</h4>
      <ul className="mt-2 list-disc pl-5 space-y-1 text-sm text-text-muted">
        {RETAINED_DATA.map((item) => <li key={item}>{item}</li>)}
      </ul>
      <p className="mt-5 text-sm text-text-primary">
        {vn
          ? 'Bạn sẽ bị đăng xuất và không đăng nhập lại được. Dữ liệu cá nhân được xoá sau 30 ngày.'
          : 'You will be signed out and cannot sign in again. Personal data is deleted after 30 days.'}
      </p>
      <p className="mt-2 text-sm text-text-primary">
        {vn
          ? 'Đơn hàng, hợp đồng hoặc tranh chấp đang chạy vẫn tiếp tục và có thể bị ảnh hưởng. Hãy hoàn tất chúng trước.'
          : 'Open orders, contracts and disputes continue and may be affected. Finish them first.'}
      </p>
      <label className="mt-5 block text-sm font-bold text-text-primary" htmlFor="delete-account-confirm">
        {vn ? `Nhập ${confirmValue} để xác nhận` : `Type ${confirmValue} to confirm`}
      </label>
      <input
        id="delete-account-confirm"
        value={typed}
        autoComplete="off"
        onChange={(event) => setTyped(event.target.value)}
        className="mt-2 w-full h-11 px-3 rounded-xl border border-border-primary bg-transparent text-sm text-text-primary"
      />
      {error && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <button
        type="button"
        disabled={!matches || busy}
        onClick={submit}
        className="mt-4 h-10 px-4 rounded-xl text-sm font-bold bg-red-600 text-white disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {vn ? 'Xoá tài khoản' : 'Delete account'}
      </button>
    </section>
  );
}
