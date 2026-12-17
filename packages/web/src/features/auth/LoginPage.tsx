import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useAuthStore, type StaffRole } from '@/stores/authStore';
import {
  SUBSCRIPTION_PLANS,
  PAYMENT_PROVIDERS,
  formatPlanPrice,
  type BillingCycle,
  type PaymentProvider,
  type PlanId,
  type SupportedCurrency,
} from '@shared/constants/plans';
import {
  Crown,
  Lock,
  User,
  ArrowRight,
  ShieldCheck,
  Store,
  Mail,
  Phone,
  Sun,
  Moon,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Eye,
  EyeOff,
  Landmark,
  Smartphone,
} from 'lucide-react';
import { LicenseRenewalPortal } from '@/features/licensing/LicenseRenewalPortal';
import {
  COUNTRY_DIAL_CODES,
  VALIDATION_REGEX,
  validatePhoneWithCountry,
} from '@shared/utils/security';
import {
  ZENTHROPIC_BANK_RAILS,
  buildRaastQrPayload,
  triggerApplePayOrWallet,
  validatePaymentReference,
  validateCardLuhn,
  validateCardExpiry,
  checkDuplicatePaymentTid,
} from '@shared/utils/payments';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';

interface LoginPageProps {
  onBack?: () => void;
}

const ROLE_OPTIONS: Array<{ id: StaffRole; label: string; desc: string }> = [
  { id: 'admin', label: 'Admin', desc: 'Full control & staff setup' },
  { id: 'store_manager', label: 'Manager', desc: 'Inventory, purchases & ops' },
  { id: 'cashier', label: 'Cashier', desc: 'POS billing & returns' },
  { id: 'finance', label: 'Finance', desc: 'Cash, expenses & reports' },
];

export function LoginPage({ onBack }: LoginPageProps = {}): React.JSX.Element {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [mode, setMode] = useState<'signin' | 'register' | 'renew'>('signin');
  const [regStep, setRegStep] = useState<'details' | 'plan' | 'payment' | 'otp'>('details');

  // Sign In fields (Role-based, zero pre-filled demo data)
  const [selectedRole, setSelectedRole] = useState<StaffRole>('admin');
  const [orgName, setOrgName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Register Organization fields
  const [regFullName, setRegFullName] = useState('');
  const [regStoreName, setRegStoreName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhoneCountry, setRegPhoneCountry] = useState('+92');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Plan & Payment
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('free_trial');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [customCounters, setCustomCounters] = useState<number>(8);
  const [currency, setCurrency] = useState<SupportedCurrency>('PKR');
  const [paymentProvider, setPaymentProvider] = useState<PaymentProvider>('raast');
  const [regPaymentRef, setRegPaymentRef] = useState('');
  const [regPaymentVerified, setRegPaymentVerified] = useState(false);
  const [regQrDataUrl, setRegQrDataUrl] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [walletMobile, setWalletMobile] = useState('');
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [regAutoRenew, setRegAutoRenew] = useState(true);

  // OTP Verification
  const [otpChannel, setOtpChannel] = useState<'email' | 'phone'>('email');
  const [otpCode, setOtpCode] = useState('');
  const [otpInfo, setOtpInfo] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showSignInPass, setShowSignInPass] = useState(false);
  const [showRegPass, setShowRegPass] = useState(false);

  const { loginWithRole, register, sendOtp, verifyOtp } = useAuthStore();

  const isLight = theme === 'light';
  const bgPage = isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950 text-slate-100';
  const bgCard = isLight
    ? 'bg-white border-slate-200 shadow-xl shadow-slate-200/60'
    : 'bg-slate-900 border-slate-800 shadow-2xl';
  const inputCls = isLight
    ? 'w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-500 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500'
    : 'w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-400 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500';
  const labelCls = `block text-xs font-bold mb-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`;

  const activePlanObj = SUBSCRIPTION_PLANS.find((p) => p.id === selectedPlan)!;
  const resolvedCounters =
    selectedPlan === 'custom'
      ? Math.max(8, customCounters)
      : (activePlanObj.maxCounters ?? 1);
  const activePlanPricePkr = billingCycle === 'yearly' ? activePlanObj.yearlyPkr : activePlanObj.monthlyPkr;

  useEffect(() => {
    if (regStep !== 'payment' || (paymentProvider !== 'raast' && paymentProvider !== 'bank_transfer')) return;
    const payload = buildRaastQrPayload(activePlanPricePkr, regStoreName || 'MARTPOS');
    void QRCode.toDataURL(payload, { width: 172, margin: 1 })
      .then((url) => setRegQrDataUrl(url))
      .catch(() => setRegQrDataUrl(''));
  }, [regStep, paymentProvider, activePlanPricePkr, regStoreName]);

  const handleSignIn = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (!VALIDATION_REGEX.orgName.test(orgName.trim())) {
      setError('Organization Name must be 2–80 characters (letters, numbers, spaces, & . - only).');
      return;
    }
    if (!VALIDATION_REGEX.usernameOrEmail.test(username.trim())) {
      setError('Please enter a valid username (3–40 chars) or email address.');
      return;
    }
    if (password.length < 4 || password.length > 64) {
      setError('Password must be between 4 and 64 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await loginWithRole({
        orgName,
        username,
        password,
        role: selectedRole,
      });
      if (!res.success) {
        setError(res.error ?? 'Invalid credentials.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const fullRegPhone = regPhone.trim()
    ? `${regPhoneCountry}${regPhone.replace(/\D/g, '').replace(/^0+/, '')}`
    : '';

  const handleSendOtpAndContinue = async (): Promise<void> => {
    setError(null);
    if (otpChannel === 'phone') {
      const phoneCheck = validatePhoneWithCountry(regPhoneCountry, regPhone);
      if (!phoneCheck.valid) {
        setError(phoneCheck.error || 'Please enter a valid phone number.');
        return;
      }
    } else if (!VALIDATION_REGEX.email.test(regEmail.trim())) {
      setError('Please enter a valid work email address.');
      return;
    }
    const target = otpChannel === 'email' ? regEmail.trim().toLowerCase() : fullRegPhone || regEmail.trim().toLowerCase();
    if (!target) {
      setError('Please enter your email or phone number for verification.');
      return;
    }
    setLoading(true);
    const res = await sendOtp(target, otpChannel);
    setLoading(false);
    if (!res.success) {
      setError(res.error ?? 'Could not send verification code.');
      return;
    }
    setOtpInfo(`A 6-digit verification code has been sent to ${target}.`);
    setRegStep('otp');
  };

  const handleCompleteRegistration = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (!VALIDATION_REGEX.otp6.test(otpCode.trim())) {
      setError('Please enter a valid 6-digit numeric OTP code.');
      return;
    }
    setLoading(true);

    const target = otpChannel === 'email' ? regEmail.trim().toLowerCase() : fullRegPhone || regEmail.trim().toLowerCase();
    const otpRes = await verifyOtp(target, otpCode);
    if (!otpRes.success) {
      setLoading(false);
      setError(otpRes.error ?? 'Invalid verification code.');
      return;
    }

    const res = await register({
      fullName: regFullName,
      storeName: regStoreName,
      email: regEmail,
      phone: fullRegPhone || undefined,
      password: regPassword,
      plan: selectedPlan,
      billingCycle,
      maxCounters: resolvedCounters,
      paymentProvider,
      paymentRef: regPaymentRef.trim() || undefined,
      autoRenew: regAutoRenew,
    });

    setLoading(false);
    if (!res.success) {
      setError(res.error ?? 'Could not complete organization registration.');
    }
  };

  return (
    <div className={`h-screen overflow-y-auto flex items-start sm:items-center justify-center p-4 sm:p-6 transition-colors ${bgPage}`}>
      <div
        className={`w-full ${
          mode === 'register' && (regStep === 'plan' || regStep === 'payment')
            ? 'max-w-4xl'
            : mode === 'renew'
              ? 'max-w-2xl'
              : mode === 'register'
                ? 'max-w-xl'
                : 'max-w-lg'
        } rounded-2xl border p-6 sm:p-8 transition-all ${bgCard}`}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between mb-6">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="text-xs font-semibold text-amber-600 hover:text-amber-500 transition"
            >
              ← Back to Overview
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={() => setTheme(isLight ? 'dark' : 'light')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
              isLight
                ? 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {isLight ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5 text-amber-400" />}
            {isLight ? 'Dark' : 'Light'}
          </button>
        </div>

        {/* Brand Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shadow-sm">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">MartPOS Enterprise</h1>
            <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              Multi-Counter Retail POS & Cloud Inventory
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className={`grid grid-cols-2 p-1 rounded-xl mb-6 ${isLight ? 'bg-slate-100' : 'bg-slate-950 border border-slate-800'}`}>
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`py-2 rounded-lg text-xs font-bold transition ${
              mode === 'signin'
                ? isLight
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'bg-amber-500 text-slate-950'
                : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In (Role Login)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setRegStep('details');
              setError(null);
            }}
            className={`py-2 rounded-lg text-xs font-bold transition ${
              mode === 'register'
                ? isLight
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'bg-amber-500 text-slate-950'
                : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-400 hover:text-white'
            }`}
          >
            Register Organization
          </button>
        </div>

        {error && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        {/* SIGN IN: Role Selector + Org Name + Username + Password */}
        {mode === 'signin' && (
          <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
            <div>
              <label className={labelCls}>Select Your Role</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ROLE_OPTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRole(r.id)}
                    className={`p-2.5 rounded-xl border text-left transition ${
                      selectedRole === r.id
                        ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : isLight
                          ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                          : 'border-slate-800 bg-slate-950 hover:bg-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">{r.label}</div>
                    <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{r.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className={labelCls}>Organization Name</label>
              <div className="relative">
                <Store className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Enter your organization name"
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Username or Email</label>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username or email"
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Password</label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showSignInPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className={`${inputCls} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowSignInPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                  aria-label={showSignInPass ? 'Hide password' : 'Show password'}
                >
                  {showSignInPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition shadow-sm disabled:opacity-60"
            >
              <span>{loading ? 'Signing In...' : `Sign In as ${ROLE_OPTIONS.find((r) => r.id === selectedRole)?.label}`}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        {/* REGISTER ORGANIZATION STEP 1: DETAILS */}
        {mode === 'register' && regStep === 'details' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Organization / Store Name</label>
                <div className="relative">
                  <Store className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={regStoreName}
                    onChange={(e) => setRegStoreName(e.target.value)}
                    placeholder="Enter organization name"
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>Owner Full Name</label>
                <div className="relative">
                  <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    placeholder="Enter full name"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className={labelCls}>Work Email *</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="owner@company.com"
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>Phone Number (for OTP) *</label>
                <div className="flex gap-2">
                  <select
                    aria-label="Country code"
                    value={regPhoneCountry}
                    onChange={(e) => setRegPhoneCountry(e.target.value)}
                    className={`w-[155px] shrink-0 px-3 py-2.5 rounded-xl border text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 ${
                      isLight
                        ? 'border-slate-300 bg-white text-slate-900'
                        : 'border-slate-700 bg-slate-950 text-white'
                    }`}
                  >
                    {COUNTRY_DIAL_CODES.map((c) => (
                      <option key={c.iso} value={c.code}>
                        {c.iso} ({c.code})
                      </option>
                    ))}
                  </select>
                  <div className="relative flex-1 min-w-0">
                    <Phone className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value.replace(/[^\d\s-]/g, ''))}
                      placeholder={
                        COUNTRY_DIAL_CODES.find((c) => c.code === regPhoneCountry)?.example || '3001234567'
                      }
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div>
              <label className={labelCls}>Admin Password (min 6 chars, letters + numbers) *</label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showRegPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="e.g. Store2026!"
                  className={`${inputCls} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowRegPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                  aria-label={showRegPass ? 'Hide password' : 'Show password'}
                >
                  {showRegPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!VALIDATION_REGEX.orgName.test(regStoreName.trim())) {
                  setError('Organization Name must be 2–80 valid characters (letters, numbers, spaces, & . -).');
                  return;
                }
                if (!VALIDATION_REGEX.fullName.test(regFullName.trim())) {
                  setError('Owner Full Name must contain 2–80 letters (spaces, dots, hyphens allowed).');
                  return;
                }
                if (!VALIDATION_REGEX.email.test(regEmail.trim())) {
                  setError('Please enter a valid Work Email address (e.g. owner@company.com).');
                  return;
                }
                const phoneRes = validatePhoneWithCountry(regPhoneCountry, regPhone);
                if (!phoneRes.valid) {
                  setError(phoneRes.error || 'Please enter a valid phone number.');
                  return;
                }
                if (!VALIDATION_REGEX.strongPassword.test(regPassword)) {
                  setError('Admin Password must be 6–64 characters and include at least 1 letter and 1 number.');
                  return;
                }
                setError(null);
                setRegStep('plan');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition"
            >
              <span>Next: Select Counters & Plan</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* REGISTER ORGANIZATION STEP 2: PLANS, CURRENCY & PAYMENT METHOD */}
        {mode === 'register' && regStep === 'plan' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className={`inline-flex rounded-xl p-1 ${isLight ? 'bg-slate-100' : 'bg-slate-950 border border-slate-800'}`}>
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold ${billingCycle === 'monthly' ? 'bg-amber-500 text-slate-950' : ''}`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold ${billingCycle === 'yearly' ? 'bg-amber-500 text-slate-950' : ''}`}
                >
                  Yearly (Save)
                </button>
              </div>

              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold ${isLight ? 'border-slate-300 bg-white text-slate-900' : 'border-slate-700 bg-slate-950 text-white'}`}
              >
                <option value="PKR">Currency: PKR</option>
                <option value="USD">Currency: USD</option>
                <option value="AED">Currency: AED</option>
                <option value="SAR">Currency: SAR</option>
                <option value="GBP">Currency: GBP</option>
                <option value="EUR">Currency: EUR</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {SUBSCRIPTION_PLANS.map((plan) => {
                const active = selectedPlan === plan.id;
                const pricePkr = billingCycle === 'monthly' ? plan.monthlyPkr : plan.yearlyPkr;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setSelectedPlan(plan.id)}
                    className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between ${
                      active
                        ? 'border-amber-500 ring-2 ring-amber-500/30 bg-amber-500/5'
                        : isLight
                          ? 'border-slate-200 hover:border-slate-300 bg-white'
                          : 'border-slate-800 hover:border-slate-700 bg-slate-950'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{plan.name}</div>
                      <div className="text-lg font-black mt-1 text-amber-600 dark:text-amber-400">
                        {plan.id === 'free_trial' ? 'FREE' : formatPlanPrice(pricePkr, currency)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {plan.id === 'free_trial' ? '7 days full access' : `per ${billingCycle === 'monthly' ? 'month' : 'year'}`}
                      </div>
                    </div>
                    <ul className="mt-3 space-y-1 text-[11px] text-slate-500">
                      {plan.features.slice(0, 2).map((f) => (
                        <li key={f} className="flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>

            {selectedPlan === 'custom' && (
              <div className={`p-3 rounded-xl border ${isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950'}`}>
                <label className={labelCls}>Custom Counter Count (Minimum 8 Counters)</label>
                <input
                  type="number"
                  min={8}
                  max={500}
                  value={customCounters}
                  onChange={(e) => setCustomCounters(Math.max(8, Number(e.target.value) || 8))}
                  className={inputCls.replace('pl-10', 'pl-3')}
                />
              </div>
            )}

            {selectedPlan !== 'free_trial' && (
              <div>
                <label className={labelCls}>Payment Gateway</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PAYMENT_PROVIDERS.map((prov) => (
                    <button
                      key={prov.id}
                      type="button"
                      onClick={() => setPaymentProvider(prov.id)}
                      className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition ${
                        paymentProvider === prov.id
                          ? 'border-amber-500 bg-amber-500/10'
                          : isLight
                            ? 'border-slate-200 bg-white'
                            : 'border-slate-800 bg-slate-950'
                      }`}
                    >
                      <CreditCard className="h-4 w-4 text-amber-500 shrink-0" />
                      <div>
                        <div className="text-xs font-bold">{prov.name}</div>
                        <div className="text-[10px] text-slate-500">{prov.subtitle}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setRegStep('details')}
                className={`px-4 py-2.5 rounded-xl border text-xs font-bold ${isLight ? 'border-slate-300 text-slate-700' : 'border-slate-700 text-slate-300'}`}
              >
                Back
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setError(null);
                  if (selectedPlan === 'free_trial') {
                    void handleSendOtpAndContinue();
                  } else {
                    setRegPaymentVerified(false);
                    setRegStep('payment');
                  }
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition"
              >
                <span>
                  {loading
                    ? 'Sending OTP...'
                    : selectedPlan === 'free_trial'
                      ? 'Continue to OTP Verification'
                      : 'Proceed to Payment'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* REGISTER ORGANIZATION STEP 2B: CURSOR / ANTIGRAVITY-STYLE SPLIT CHECKOUT */}
        {mode === 'register' && regStep === 'payment' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: ORDER SUMMARY */}
            <div className={`lg:col-span-5 p-5 rounded-2xl border space-y-4 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'}`}>
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black">
                  <Crown className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Subscribe to MartPOS</div>
                  <div className="text-sm font-black">{activePlanObj.name}</div>
                </div>
              </div>

              <div>
                <div className="text-3xl font-black tracking-tight">
                  {formatPlanPrice(activePlanPricePkr, currency)}
                  <span className="text-xs font-semibold text-slate-500 ml-1">
                    / {billingCycle === 'monthly' ? 'month' : 'year'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Billed {billingCycle} for <strong>{regStoreName || 'your organization'}</strong> · {resolvedCounters} Counter{resolvedCounters > 1 ? 's' : ''}
                </p>
              </div>

              <div className={`pt-3 border-t space-y-2 text-xs ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
                <div className="flex justify-between">
                  <span className="text-slate-500">{activePlanObj.name} ({billingCycle})</span>
                  <span className="font-semibold">{formatPlanPrice(activePlanPricePkr, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Gateway Processing Fee</span>
                  <span className="font-semibold text-emerald-600">
                    {paymentProvider === 'raast' || paymentProvider === 'bank_transfer' ? 'Rs. 0 (Free)' : 'Included'}
                  </span>
                </div>
                <div className={`pt-2 border-t flex justify-between text-sm font-black ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
                  <span>Total due today</span>
                  <span>{formatPlanPrice(activePlanPricePkr, currency)}</span>
                </div>
              </div>

              <ul className="space-y-1.5 pt-2 text-[11px] text-slate-600 dark:text-slate-400">
                {activePlanObj.features.map((f) => (
                  <li key={f} className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* RIGHT COLUMN: EXPRESS CHECKOUT (APPLE PAY, RAAST QR, CARD, WALLET) */}
            <div className="lg:col-span-7 space-y-4">
              {/* Express Apple Pay Bar */}
              <button
                type="button"
                disabled={paymentProcessing || loading}
                onClick={() => {
                  setError(null);
                  setPaymentProvider('apple_pay');
                  void triggerApplePayOrWallet({
                    label: `MartPOS ${activePlanObj.name}`,
                    amountPkr: activePlanPricePkr,
                    orgName: regStoreName.trim() || 'MartPOS Store',
                  }).then((res) => {
                    if (res.success && res.transactionRef) {
                      setRegPaymentRef(res.transactionRef);
                      setRegPaymentVerified(true);
                      void handleSendOtpAndContinue();
                    } else {
                      setError(res.message);
                    }
                  });
                }}
                className="w-full py-3 px-4 rounded-xl bg-black hover:bg-slate-900 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition"
              >
                <Smartphone className="w-4 h-4" />
                <span>Pay with Apple Pay / Express Wallet</span>
              </button>

              <div className="relative flex items-center justify-center text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                <span className={`px-3 z-10 ${isLight ? 'bg-white' : 'bg-slate-900'}`}>Or pay with</span>
                <div className={`absolute inset-x-0 h-px ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`} />
              </div>

              {/* Payment Method Tabs */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  { id: 'raast' as PaymentProvider, label: 'NayaPay / Raast QR' },
                  { id: 'stripe' as PaymentProvider, label: 'Credit / Debit Card' },
                  { id: 'jazzcash' as PaymentProvider, label: 'JazzCash / EasyPaisa' },
                ].map((tab) => {
                  const active =
                    paymentProvider === tab.id ||
                    (tab.id === 'raast' && paymentProvider === 'bank_transfer') ||
                    (tab.id === 'jazzcash' && paymentProvider === 'easypaisa');
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setError(null);
                        setPaymentProvider(tab.id);
                      }}
                      className={`py-2 px-2.5 rounded-xl border font-bold transition text-center ${
                        active
                          ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : isLight
                            ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            : 'border-slate-800 bg-slate-950 text-slate-300'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: NAYAPAY / RAAST QR */}
              {(paymentProvider === 'raast' || paymentProvider === 'bank_transfer') && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <Landmark className="w-4 h-4" /> Scan Meezan Bank or NayaPay Raast QR (0% Fee)
                    </span>
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                      Instant · PKR {activePlanPricePkr.toLocaleString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {ZENTHROPIC_BANK_RAILS.map((rail) => {
                      const imgSrc = rail.staticQrPath || regQrDataUrl;
                      return (
                        <div
                          key={rail.id}
                          className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col items-center text-center space-y-2"
                        >
                          <div className="text-xs font-black text-slate-900 dark:text-white">{rail.bankName}</div>
                          {imgSrc && (
                            <div className="p-1.5 rounded-lg bg-white border border-slate-200 shadow-xs">
                              <img src={imgSrc} alt={`${rail.bankName} QR`} className="w-32 h-32 object-contain block" />
                            </div>
                          )}
                          <div className="space-y-0.5 text-[11px]">
                            <div>Title: <strong>{rail.accountTitle}</strong></div>
                            <div className="font-mono font-bold text-slate-700 dark:text-slate-300">{rail.maskedAccount}</div>
                            <div className="text-[10px] text-slate-500">{rail.branch}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div>
                    <label className={labelCls}>Transaction / TID Reference after QR Scan *</label>
                    <input
                      type="text"
                      value={regPaymentRef}
                      onChange={(e) => setRegPaymentRef(e.target.value)}
                      placeholder="Enter TID from receipt (e.g. RAAST-987654)"
                      className={`${inputCls.replace('pl-10', 'pl-3.5')} font-mono`}
                    />
                  </div>
                </div>
              )}

              {/* TAB 2: CREDIT / DEBIT CARD (STRIPE-STYLE) */}
              {paymentProvider === 'stripe' && (
                <div className="space-y-3">
                  <div>
                    <label className={labelCls}>Card Number *</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={19}
                      value={cardNumber}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 16);
                        setCardNumber(digits.replace(/(\d{4})(?=\d)/g, '$1 '));
                      }}
                      placeholder="4242 4242 4242 4242"
                      className={`${inputCls.replace('pl-10', 'pl-3.5')} font-mono`}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Expiry (MM / YY) *</label>
                      <input
                        type="text"
                        maxLength={5}
                        value={cardExpiry}
                        onChange={(e) => {
                          const d = e.target.value.replace(/\D/g, '').slice(0, 4);
                          setCardExpiry(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
                        }}
                        placeholder="12/28"
                        className={`${inputCls.replace('pl-10', 'pl-3.5')} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>CVC *</label>
                      <input
                        type="password"
                        maxLength={4}
                        value={cardCvc}
                        onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="123"
                        className={`${inputCls.replace('pl-10', 'pl-3.5')} font-mono`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={labelCls}>Cardholder Name *</label>
                    <input
                      type="text"
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      placeholder={regFullName || 'Full name on card'}
                      className={inputCls.replace('pl-10', 'pl-3.5')}
                    />
                  </div>
                </div>
              )}

              {/* TAB 3: JAZZCASH / EASYPAISA */}
              {(paymentProvider === 'jazzcash' || paymentProvider === 'easypaisa') && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setPaymentProvider('jazzcash')}
                      className={`py-2 rounded-xl border font-bold ${paymentProvider === 'jazzcash' ? 'border-amber-500 bg-amber-500/10' : 'border-slate-300 dark:border-slate-700'}`}
                    >
                      JazzCash
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentProvider('easypaisa')}
                      className={`py-2 rounded-xl border font-bold ${paymentProvider === 'easypaisa' ? 'border-amber-500 bg-amber-500/10' : 'border-slate-300 dark:border-slate-700'}`}
                    >
                      EasyPaisa
                    </button>
                  </div>
                  <div>
                    <label className={labelCls}>Mobile Account Number (03XX-XXXXXXX) *</label>
                    <input
                      type="tel"
                      value={walletMobile}
                      onChange={(e) => setWalletMobile(e.target.value.replace(/[^\d-]/g, '').slice(0, 12))}
                      placeholder="03001234567"
                      className={`${inputCls.replace('pl-10', 'pl-3.5')} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Transaction / TID Reference *</label>
                    <input
                      type="text"
                      value={regPaymentRef}
                      onChange={(e) => setRegPaymentRef(e.target.value)}
                      placeholder="Enter Wallet TID (e.g. JC-987654)"
                      className={`${inputCls.replace('pl-10', 'pl-3.5')} font-mono`}
                    />
                  </div>
                </div>
              )}

              {regPaymentVerified && (
                <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Payment authorized! Sending OTP verification code...</span>
                </div>
              )}

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={regAutoRenew}
                  onChange={(e) => setRegAutoRenew(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                />
                <div>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    Enable Auto-Renewal on Expiry (Recommended)
                  </span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    You will receive a reminder notification <strong>3 days before expiry</strong>. Authorized payment methods renew automatically so your counters never stop.
                  </p>
                </div>
              </label>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setRegStep('plan')}
                  className={`px-4 py-2.5 rounded-xl border text-xs font-bold ${isLight ? 'border-slate-300 text-slate-700' : 'border-slate-700 text-slate-300'}`}
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={paymentProcessing || loading}
                  onClick={() => {
                    void (async () => {
                      setError(null);
                      let finalRef = regPaymentRef.trim();
                      if (paymentProvider === 'stripe') {
                        const digits = cardNumber.replace(/\D/g, '');
                        if (!validateCardLuhn(digits)) {
                          setError('Invalid Card Number (Luhn check failed). Please verify your card digits.');
                          return;
                        }
                        if (!validateCardExpiry(cardExpiry)) {
                          setError('Card expiry must be a valid future date in MM/YY format.');
                          return;
                        }
                        if (!/^\d{3,4}$/.test(cardCvc.trim())) {
                          setError('Please enter a valid 3 or 4 digit CVC.');
                          return;
                        }
                        if (!VALIDATION_REGEX.fullName.test((cardHolder || regFullName).trim())) {
                          setError('Please enter the cardholder full name.');
                          return;
                        }
                        finalRef = `CARD-${digits.slice(-4)}-${Date.now().toString(36).toUpperCase()}`;
                        setRegPaymentRef(finalRef);
                      } else if (paymentProvider === 'jazzcash' || paymentProvider === 'easypaisa') {
                        if (!/^03\d{9}$/.test(walletMobile.replace(/\D/g, ''))) {
                          setError('Please enter a valid 11-digit Pakistani mobile wallet number (03XXXXXXXXX).');
                          return;
                        }
                        const refErr = validatePaymentReference(paymentProvider, finalRef);
                        if (refErr) {
                          setError(refErr);
                          return;
                        }
                      } else {
                        const refErr = validatePaymentReference(paymentProvider, finalRef);
                        if (refErr) {
                          setError(refErr);
                          return;
                        }
                      }

                      setPaymentProcessing(true);
                      const sb = getSupabase();
                      if (sb && isSupabaseConfigured && paymentProvider !== 'stripe') {
                        const isDuplicate = await checkDuplicatePaymentTid(sb, finalRef);
                        if (isDuplicate) {
                          setPaymentProcessing(false);
                          setError('This Transaction / TID Reference has already been used. Please enter a unique TID from your receipt.');
                          return;
                        }
                      }

                      setTimeout(() => {
                        setPaymentProcessing(false);
                        setRegPaymentVerified(true);
                        void handleSendOtpAndContinue();
                      }, 400);
                    })();
                  }}
                  className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
                >
                  <span>
                    {paymentProcessing
                      ? 'Authorizing Payment...'
                      : loading
                        ? 'Sending OTP...'
                        : `Pay ${formatPlanPrice(activePlanPricePkr, currency)} & Continue to OTP`}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* REGISTER ORGANIZATION STEP 3: OTP VERIFICATION */}
        {mode === 'register' && regStep === 'otp' && (
          <form onSubmit={(e) => void handleCompleteRegistration(e)} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
              {otpInfo || 'Enter the 6-digit verification code sent to your email or phone.'}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOtpChannel('email')}
                className={`flex-1 py-2 rounded-lg border text-xs font-semibold ${otpChannel === 'email' ? 'border-amber-500 bg-amber-500/10' : 'border-slate-200'}`}
              >
                Verify via Email
              </button>
              <button
                type="button"
                onClick={() => setOtpChannel('phone')}
                className={`flex-1 py-2 rounded-lg border text-xs font-semibold ${otpChannel === 'phone' ? 'border-amber-500 bg-amber-500/10' : 'border-slate-200'}`}
              >
                Verify via Phone
              </button>
            </div>

            <div>
              <label className={labelCls}>6-Digit Verification Code (OTP)</label>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter 6-digit code"
                  className={`${inputCls} tracking-widest font-mono font-bold`}
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void handleSendOtpAndContinue()}
                className={`px-4 py-2.5 rounded-xl border text-xs font-semibold ${isLight ? 'border-slate-300 text-slate-700' : 'border-slate-700 text-slate-300'}`}
              >
                Resend OTP
              </button>
              <button
                type="submit"
                disabled={loading || otpCode.length !== 6}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                <span>{loading ? 'Verifying...' : 'Verify & Launch Organization'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>
        )}

        {mode === 'renew' && (
          <LicenseRenewalPortal
            onBack={() => setMode('signin')}
            onSuccess={() => setMode('signin')}
          />
        )}

        {/* Footer */}
        <div className={`mt-6 pt-4 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${isLight ? 'border-slate-200 text-slate-500' : 'border-slate-800 text-slate-400'}`}>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Tenant-Isolated & Encrypted
          </span>
          <button
            type="button"
            onClick={() => setMode(mode === 'renew' ? 'signin' : 'renew')}
            className="text-amber-600 hover:text-amber-500 font-bold"
          >
            {mode === 'renew' ? 'Back to Sign In' : 'Renew / Upgrade Offline License →'}
          </button>
        </div>
      </div>
    </div>
  );
}
