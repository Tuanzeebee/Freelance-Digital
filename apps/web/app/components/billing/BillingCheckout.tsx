'use client';
// Plan checkout in two steps (UI spec §3): confirm the plan and the invoice details, then pay by
// VietQR or card. The page never decides a plan is paid; it shows what billing-service reports.
import React, { useState } from 'react';
import { Check, CheckCircle2, CreditCard, RotateCcw } from 'lucide-react';

import {
  type BillingMe, type CheckoutResult, type InvoiceKind, newIdempotencyKey, type Plan, planLabel, type PlanCode, type Rail,
  useBillingMe, useCheckout, useInvoice, usePlans, useRefreshInvoice,
} from '@/lib/billing';
import { formatDay, formatVND } from '@/lib/format';

import { BackLink, Button, ErrorBox, Field, input, Lang, Segmented, Shimmer, t } from '../marketplace/ui';
import SandboxBanner from '../shared/SandboxBanner';
import PaymentQR from './PaymentQR';

interface Props {
  lang: Lang;
  plan: PlanCode;
  kind: InvoiceKind;
  onChangePlan: () => void;
  /** After billing reports the invoice paid. */
  onDone: () => void;
}

/** What the server will charge (ADR-048 D15): the intro price once, on a first Plus. Display only. */
export function checkoutAmount(plan: Plan, kind: InvoiceKind, introAvailable: boolean): number {
  return kind === 'new' && introAvailable && plan.intro_price_vnd != null ? plan.intro_price_vnd : plan.price_vnd;
}

/** Card payments sell new plans and upgrade a plan Stripe already bills (billing railAllowed). */
export function cardAllowed(rails: Rail[], kind: InvoiceKind, me?: BillingMe): boolean {
  if (!rails.includes('stripe')) return false;
  return kind === 'new' || (kind === 'upgrade' && me?.subscription?.rail === 'stripe');
}

export default function BillingCheckout(props: Props) {
  const plans = usePlans();
  const me = useBillingMe();
  if (plans.isError || me.isError) {
    return <ErrorBox lang={props.lang} error={plans.error ?? me.error} onRetry={() => { void plans.refetch(); void me.refetch(); }} />;
  }
  const plan = plans.data?.plans.find((p) => p.code === props.plan);
  if (!plans.data || !me.data || !plan) return <Shimmer className="h-96 rounded-2xl" />;
  return <Checkout {...props} planRow={plan} rails={plans.data.rails} me={me.data} />;
}

type BuyerType = 'personal' | 'business';

interface Buyer {
  type: BuyerType;
  name: string;
  taxCode: string;
  address: string;
}

const taxCodeRe = /^[0-9]{10}(-[0-9]{3})?$/; // billing-service checks the same: 10 digits, branch -NNN

/** A business invoice names the company and its tax code; a personal one needs neither. */
function buyerErrors(lang: Lang, b: Buyer): { name?: string; taxCode?: string } {
  if (b.type === 'personal') return {};
  const tax = b.taxCode.trim();
  return {
    name: b.name.trim() ? undefined : t(lang, 'Nhập tên công ty', 'Enter the company name'),
    taxCode: !tax ? t(lang, 'Nhập mã số thuế', 'Enter the tax code')
      : taxCodeRe.test(tax) ? undefined : t(lang, 'Mã số thuế gồm 10 chữ số, chi nhánh thêm -001', 'A tax code is 10 digits, a branch adds -001'),
  };
}

function Checkout({ lang, kind, planRow, rails, me, onChangePlan, onDone }: Props & { planRow: Plan; rails: Rail[]; me: BillingMe }) {
  const [buyer, setBuyer] = useState<Buyer>({ type: 'personal', name: '', taxCode: '', address: '' });
  const [confirmed, setConfirmed] = useState(false);
  const [tried, setTried] = useState(false);
  const errors = tried ? buyerErrors(lang, buyer) : {};
  const business = buyer.type === 'business';
  const [rail, setRail] = useState<Rail>('vietqr');
  // One key per opened checkout: a double click opens one invoice. Editing the details starts over.
  const [key, setKey] = useState(newIdempotencyKey);
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const checkout = useCheckout();
  const refresh = useRefreshInvoice();
  const invoice = useInvoice(result?.invoice.id);
  const status = invoice.data?.status ?? result?.invoice.status;
  const card = cardAllowed(rails, kind, me);
  const amount = result?.invoice.amount_vnd ?? checkoutAmount(planRow, kind, me.intro_available);
  const title = planLabel(lang, planRow.code);

  const edit = () => {
    setConfirmed(false);
    setResult(null);
    setKey(newIdempotencyKey());
    checkout.reset();
  };
  const pay = (r: Rail) =>
    checkout.mutate(
      { plan: planRow.code, kind, rail: r, key, buyer_name: buyer.name.trim() || undefined, buyer_tax_code: (business && buyer.taxCode.trim()) || undefined, buyer_address: buyer.address.trim() || undefined },
      {
        onSuccess: (res) => {
          if (res.checkout_url) window.location.assign(res.checkout_url);
          else setResult(res);
        },
      },
    );

  if (status === 'paid') {
    return (
      <div className="max-w-xl rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-6" role="status">
        <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" strokeWidth={2} aria-hidden />
        <h1 className="mt-3 text-xl font-extrabold text-text-primary">{t(lang, `Gói ${title} đã kích hoạt`, `${title} is active`)}</h1>
        <p className="mt-1 text-sm text-text-muted">{t(lang, 'Ngân hàng đã báo nhận tiền. Số dự án và Credit mới đã áp dụng.', 'The bank reported the payment. Your new limits and Credits apply now.')}</p>
        <Button className="mt-5 h-11" onClick={onDone}>{t(lang, 'Xem gói của tôi', 'See my plan')}</Button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <SandboxBanner lang={lang} />
      <div className="space-y-3">
        <BackLink onClick={onChangePlan}>{t(lang, 'Quay lại', 'Back')}</BackLink>
        <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-text-primary">{kindTitle(lang, kind, title)}</h1>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        <Summary lang={lang} planRow={planRow} kind={kind} amount={amount} me={me} />

        <div className="lg:order-1 space-y-4 min-w-0">
          {confirmed ? (
            <div className="rounded-2xl border border-border-primary bg-bg-card p-5 flex flex-wrap items-center gap-4">
              <span className="w-7 h-7 rounded-full grid place-items-center bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                <Check className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden />
              </span>
              <div className="flex-1 min-w-[12rem]">
                <p className="font-bold text-sm text-text-primary">{t(lang, 'Thông tin hoá đơn', 'Invoice details')}</p>
                <p className="text-sm text-text-muted break-words">
                  {buyer.name.trim()
                    ? <>{buyer.name.trim()}{business && buyer.taxCode.trim() && <>, {t(lang, 'MST', 'Tax code')} <span className="font-mono">{buyer.taxCode.trim()}</span></>}</>
                    : t(lang, 'Hoá đơn đứng tên tài khoản của bạn', 'Invoice in your account name')}
                </p>
              </div>
              <button type="button" onClick={edit} className="min-h-11 px-2 text-sm font-semibold text-brand-cobalt cursor-pointer">{t(lang, 'Sửa', 'Edit')}</button>
            </div>
          ) : (
            <form
              className="rounded-2xl border border-border-primary bg-bg-card p-6 space-y-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                const errs = buyerErrors(lang, buyer);
                setTried(true);
                if (!errs.name && !errs.taxCode) setConfirmed(true);
              }}
            >
              <StepHead n={1} text={t(lang, 'Thông tin hoá đơn', 'Invoice details')} />
              <Segmented<BuyerType> id="billing-buyer" ariaLabel={t(lang, 'Hoá đơn cho', 'Invoice for')} value={buyer.type}
                onChange={(type) => { setBuyer({ ...buyer, type }); setTried(false); }}
                options={[{ value: 'personal', label: t(lang, 'Cá nhân', 'Personal') }, { value: 'business', label: t(lang, 'Doanh nghiệp', 'Business') }]} />
              <p className="text-sm text-text-muted">
                {business
                  ? t(lang, 'Hoá đơn đứng tên công ty. Tên công ty và mã số thuế là bắt buộc.', 'The invoice names your company. Company name and tax code are required.')
                  : t(lang, 'Không bắt buộc. Để trống thì hoá đơn đứng tên tài khoản của bạn.', 'Optional. Left empty, the invoice uses your account name.')}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={business ? t(lang, 'Tên công ty', 'Company name') : t(lang, 'Họ và tên', 'Full name')} error={errors.name} className={business ? '' : 'sm:col-span-2'}>
                  <input className={input} value={buyer.name} maxLength={200} autoComplete={business ? 'organization' : 'name'}
                    aria-invalid={errors.name ? true : undefined} required={business}
                    onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} />
                </Field>
                {business && (
                  <Field label={t(lang, 'Mã số thuế', 'Tax code')} error={errors.taxCode}>
                    <input className={`${input} font-mono`} value={buyer.taxCode} maxLength={14} inputMode="numeric" required
                      aria-invalid={errors.taxCode ? true : undefined}
                      onChange={(e) => setBuyer({ ...buyer, taxCode: e.target.value })} />
                  </Field>
                )}
                <Field label={t(lang, 'Địa chỉ', 'Address')} className="sm:col-span-2">
                  <input className={input} value={buyer.address} maxLength={300} autoComplete="street-address" onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} />
                </Field>
              </div>
              <Button type="submit" className="h-11">{t(lang, 'Tiếp tục', 'Continue')}</Button>
            </form>
          )}

          {confirmed && (
            <section className="rounded-2xl border border-border-primary bg-bg-card p-6 space-y-5" aria-label={t(lang, 'Thanh toán', 'Payment')}>
              <StepHead n={2} text={t(lang, 'Thanh toán', 'Payment')} />
              {card && !result && (
                <Segmented id="billing-rail" ariaLabel={t(lang, 'Cách thanh toán', 'Payment method')} value={rail} onChange={setRail}
                  options={[{ value: 'vietqr', label: 'VietQR' }, { value: 'stripe', label: t(lang, 'Thẻ quốc tế', 'Card') }]} />
              )}
              {!result && (rail === 'vietqr' || !card) && (
                <>
                  <p className="text-sm text-text-muted max-w-prose">{t(lang, 'Prova tạo mã VietQR riêng cho hoá đơn này. Mã có hiệu lực 15 phút.', 'Prova makes a VietQR code for this invoice. It stays valid for 15 minutes.')}</p>
                  <Button className="h-11" loading={checkout.isPending} onClick={() => pay('vietqr')}>{t(lang, `Lấy mã VietQR ${formatVND(amount)}`, `Get the VietQR code for ${formatVND(amount)}`)}</Button>
                </>
              )}
              {!result && card && rail === 'stripe' && (
                <>
                  <p className="text-sm text-text-muted max-w-prose">{t(lang, 'Bạn sẽ chuyển sang trang thanh toán của Stripe, rồi quay lại Prova.', 'You go to Stripe to pay, then come back to Prova.')}</p>
                  <Button className="h-11" loading={checkout.isPending} onClick={() => pay('stripe')}>
                    <CreditCard className="w-4 h-4" strokeWidth={2} aria-hidden />
                    {t(lang, 'Thanh toán bằng thẻ', 'Pay by card')}
                  </Button>
                </>
              )}
              {checkout.error && <ErrorBox lang={lang} error={checkout.error} />}

              {result?.qr && status === 'open' && (
                <>
                  <PaymentQR
                    lang={lang}
                    imageUrl={result.qr.image_url}
                    alt={t(lang, `Mã VietQR cho hoá đơn ${result.invoice.number}`, `VietQR code for invoice ${result.invoice.number}`)}
                    amountVnd={result.qr.amount_vnd}
                    accountNo={result.qr.account_no}
                    accountName={result.qr.account_name}
                    content={result.qr.content}
                    expiresAt={result.invoice.expires_at}
                    note={t(lang, `Ghi đúng nội dung "${result.qr.content}". Gói kích hoạt khi ngân hàng báo nhận đúng ${formatVND(result.qr.amount_vnd)}; chuyển sai số tiền thì Prova đối soát thủ công.`, `Use the note "${result.qr.content}". The plan starts when the bank reports exactly ${formatVND(result.qr.amount_vnd)}; a different amount is checked by hand.`)}
                  />
                </>
              )}
              {result && status === 'open' && !result.qr && (
                <p className="text-sm text-text-muted" role="status">{t(lang, 'Đang chờ Stripe xác nhận thanh toán.', 'Waiting for Stripe to confirm the payment.')}</p>
              )}
              {result && status === 'expired' && (
                <div className="rounded-2xl border border-dashed border-border-primary p-5 text-sm">
                  <p className="font-bold text-text-primary">{t(lang, 'Mã đã hết hạn', 'The code expired')}</p>
                  <p className="text-text-muted mt-1">
                    {t(lang, `Mã ${result.invoice.payment_code ?? ''} không còn dùng được. Nếu bạn đã chuyển khoản, gói vẫn được kích hoạt khi ngân hàng báo.`, `Code ${result.invoice.payment_code ?? ''} can no longer be used. If you already paid, the plan still starts when the bank reports it.`)}
                  </p>
                  <Button variant="secondary" className="mt-3 h-11" loading={refresh.isPending} onClick={() => refresh.mutate(result.invoice.id, { onSuccess: setResult })}>
                    <RotateCcw className="w-4 h-4" strokeWidth={2} aria-hidden />
                    {t(lang, 'Tạo mã mới', 'Get a new code')}
                  </Button>
                  {refresh.error && <div className="mt-3"><ErrorBox lang={lang} error={refresh.error} /></div>}
                </div>
              )}
              {result && status === 'void' && (
                <p className="text-sm text-text-muted">{t(lang, 'Hoá đơn này đã được thay bằng một hoá đơn mới.', 'This invoice was replaced by a newer one.')}</p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Summary({ lang, planRow, kind, amount, me }: { lang: Lang; planRow: Plan; kind: InvoiceKind; amount: number; me: BillingMe }) {
  const title = planLabel(lang, planRow.code);
  const discount = planRow.price_vnd - amount;
  const renewFrom = kind === 'renewal' && me.subscription ? me.subscription.current_period_end : null;
  const lines = [
    planRow.project_limit == null
      ? t(lang, 'Không giới hạn tài sản đang bán và job đang mở', 'Unlimited assets on sale and open jobs')
      : t(lang, `${planRow.project_limit} tài sản đang bán và ${planRow.project_limit} job đang mở`, `${planRow.project_limit} assets on sale and ${planRow.project_limit} open jobs`),
    kind === 'upgrade'
      ? t(lang, `${planRow.period_credits} AI Credit, tháng mới bắt đầu ngay khi thanh toán`, `${planRow.period_credits} AI Credits; the new month starts when you pay`)
      : t(lang, `${planRow.period_credits} AI Credit mỗi tháng`, `${planRow.period_credits} AI Credits a month`),
    discount > 0
      ? t(lang, `Từ tháng sau ${formatVND(planRow.price_vnd)}, bạn tự gia hạn`, `${formatVND(planRow.price_vnd)} from next month, you renew yourself`)
      : t(lang, 'Không tự trừ tiền khi trả bằng VietQR', 'VietQR never charges you by itself'),
  ];
  return (
    <aside className="rounded-2xl border border-border-primary bg-bg-card p-6 lg:order-2 lg:sticky lg:top-20">
      <h2 className="font-extrabold text-text-primary">{discount > 0 ? t(lang, `${title}, tháng đầu`, `${title}, first month`) : title}</h2>
      <dl className="mt-4 text-sm space-y-3 tabular-nums">
        <div className="flex justify-between gap-4">
          <dt className="text-text-muted">{t(lang, 'Thời gian dùng', 'Length')}</dt>
          <dd className="text-right text-text-primary">
            {renewFrom
              ? t(lang, `${planRow.period_days} ngày sau ${formatDay(renewFrom)}`, `${planRow.period_days} days after ${formatDay(renewFrom)}`)
              : t(lang, `${planRow.period_days} ngày từ lúc thanh toán`, `${planRow.period_days} days from payment`)}
          </dd>
        </div>
        <div className="flex justify-between gap-4"><dt className="text-text-muted">{t(lang, 'Giá gói', 'Plan price')}</dt><dd className="text-text-primary">{formatVND(planRow.price_vnd)}</dd></div>
        {discount > 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">{t(lang, 'Ưu đãi tháng đầu', 'First-month offer')}</dt>
            <dd className="text-emerald-700 dark:text-emerald-400">−{formatVND(discount)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4 border-t border-border-primary pt-3 text-base font-extrabold text-text-primary">
          <dt>{t(lang, 'Cần thanh toán', 'To pay')}</dt>
          <dd className="text-right">
            {discount > 0 && <s className="mr-2 text-sm font-semibold text-text-muted">{formatVND(planRow.price_vnd)}</s>}
            {formatVND(amount)}
          </dd>
        </div>
      </dl>
      <ul className="mt-5 text-sm space-y-2 text-text-primary">
        {lines.map((x) => (
          <li key={x} className="flex gap-2"><Check className="w-4 h-4 mt-0.5 shrink-0 text-brand-cobalt" strokeWidth={2} aria-hidden />{x}</li>
        ))}
      </ul>
    </aside>
  );
}

function StepHead({ n, text }: { n: number; text: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-7 h-7 rounded-full grid place-items-center text-xs font-bold text-white bg-brand-cobalt tabular-nums" aria-hidden>{n}</span>
      <h2 className="font-bold text-text-primary">{text}</h2>
    </div>
  );
}

function kindTitle(lang: Lang, kind: InvoiceKind, title: string): string {
  if (kind === 'renewal') return t(lang, `Gia hạn gói ${title}`, `Renew ${title}`);
  if (kind === 'upgrade') return t(lang, `Nâng cấp lên ${title}`, `Upgrade to ${title}`);
  return t(lang, `Thanh toán gói ${title}`, `Pay for ${title}`);
}
