'use client';
// The short profile form shown as a modal in two places (spec 2026-11-16-profile-levels):
// - apply: what Apply Now needs (headline, one skill); closing it goes back to the job, so no proposal.
// - onboarding: once after the survey, name + headline (+ skills for freelancers); "Later" skips it.
// Text fields save through PATCH /profiles/me, skills through the skills editor's own save.
import React, { useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Loader2, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

import { errorMessage } from '../../../lib/api';
import { MY_PROFILE_KEY, updateMyProfile, useMyProfile, type ProfileUpdate } from '../../../lib/profile';
import { syncSessionProfile } from '../../../lib/session';
import { useDialogFocus } from '../../../lib/useDialogFocus';
import ProfileSkillsEditor from './ProfileSkillsEditor';

export interface ProfileBasicsFields { name?: boolean; headline: boolean; skills: boolean }

export default function ProfileBasicsDialog({ lang, mode, fields, onClose, onDone }: {
  lang: 'VN' | 'EN';
  mode: 'apply' | 'onboarding';
  fields: ProfileBasicsFields;
  /** apply: back to the job; onboarding: "Later". */
  onClose: () => void;
  /** After the text fields saved (onboarding). In apply mode the parent closes it once nothing is missing. */
  onDone?: () => void;
}) {
  const vn = lang === 'VN';
  const tr = (a: string, b: string) => (vn ? a : b);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose);
  const qc = useQueryClient();
  const profile = useMyProfile();
  // null = untouched, so the saved name shows once the profile loads.
  const [name, setName] = useState<string | null>(null);
  const [headline, setHeadline] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const nameValue = name ?? profile.data?.display_name ?? '';
  const apply = mode === 'apply';
  const hasText = !!fields.name || fields.headline;

  const body: ProfileUpdate = {};
  if (fields.name && nameValue.trim()) body.display_name = nameValue.trim();
  if (fields.headline && headline.trim()) body.headline = headline.trim();
  const canSave = !saving && (apply ? !!body.headline : Object.keys(body).length > 0);

  const save = async () => {
    if (!canSave) return;
    setSaving(true); setError('');
    try {
      const saved = await updateMyProfile(body);
      if (body.display_name && saved?.id) syncSessionProfile(saved.id, saved); // header shows the new name
      await qc.invalidateQueries({ queryKey: MY_PROFILE_KEY });
      onDone?.();
    } catch (e) {
      setError(errorMessage(e, lang)); // what was typed stays
    } finally {
      setSaving(false);
    }
  };

  const input = 'w-full px-3 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-sm text-text-primary outline-none focus:border-brand-cobalt';
  const label = 'block text-xs font-bold text-text-primary mb-1.5';

  return <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25, ease: 'easeOut' }}
    className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <motion.div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
      initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.25, delay: 0.05, ease: 'easeOut' }}
      className="w-full max-w-xl max-h-[90vh] outline-none bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col text-left">
      <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100 dark:border-slate-800/60">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-extrabold text-text-primary">{apply ? tr('Bổ sung hồ sơ để ứng tuyển', 'Complete your profile to apply') : tr('Hoàn thiện hồ sơ cơ bản', 'Set up your basic profile')}</h2>
          <p className="text-xs text-text-muted mt-1">{apply
            ? tr('Client đọc tiêu đề và kỹ năng của bạn đầu tiên. Bổ sung một lần, những lần sau ứng tuyển ngay.', 'Clients read your headline and skills first. Add them once and apply straight away next time.')
            : tr('Vài thông tin để người khác biết bạn là ai. Mất chưa tới một phút.', 'A few details so others know who you are. Under a minute.')}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={tr('Đóng', 'Close')} className="p-2 rounded-xl border border-border-primary text-text-muted hover:bg-bg-secondary shrink-0 cursor-pointer"><X className="w-4 h-4" /></button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {fields.name && <div>
          <label htmlFor={`${titleId}-name`} className={label}>{tr('Tên hiển thị', 'Display name')}</label>
          <input id={`${titleId}-name`} type="text" maxLength={100} value={nameValue} onChange={e => setName(e.target.value)} className={input} />
        </div>}
        {fields.headline && <div>
          <label htmlFor={`${titleId}-headline`} className={label}>{tr('Tiêu đề hồ sơ', 'Profile headline')}</label>
          <input id={`${titleId}-headline`} type="text" maxLength={160} value={headline} onChange={e => setHeadline(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
            placeholder={fields.skills ? tr('VD: UI designer cho ứng dụng SaaS', 'e.g. UI designer for SaaS apps') : tr('VD: Product manager tại công ty ABC', 'e.g. Product manager at ABC')} className={input} />
        </div>}
        {error && <p role="alert" className="text-xs font-bold text-rose-600">{error}</p>}
        {fields.skills && <ProfileSkillsEditor lang={lang} compact />}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 p-4 border-t border-slate-100 dark:border-slate-800/60">
        <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl text-xs font-bold border border-border-primary text-text-muted hover:bg-bg-secondary cursor-pointer">{apply ? tr('Quay lại job', 'Back to the job') : tr('Để sau', 'Later')}</button>
        {hasText && <button type="button" onClick={save} disabled={!canSave} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-brand-cobalt text-white hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{apply ? tr('Lưu và tiếp tục', 'Save and continue') : tr('Lưu hồ sơ', 'Save profile')}
        </button>}
      </div>
    </motion.div>
  </motion.div>;
}
