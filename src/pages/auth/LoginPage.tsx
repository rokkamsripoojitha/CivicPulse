import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck, KeyRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { DEMO_ACCOUNTS, ROLE_HOME_ROUTE } from '@/lib/constants';
import { AccessibleModal } from '@/components/common/AccessibleModal';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ThemeToggle } from '@/components/common/Controls';
import { Button, Input, Label } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

export const LoginPage: React.FC = () => {
  const { login, isDemoMode, supabaseEnvDetected, requestPasswordReset } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const profile = await login(email, password);
      navigate(ROLE_HOME_ROUTE[profile.role], { replace: true });
    } catch (err: any) {
      setError(err.message || 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
    setBusy(true);
    try {
      const profile = await login(demoEmail, demoPass);
      navigate(ROLE_HOME_ROUTE[profile.role], { replace: true });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.includes('@')) {
      toast.error('Please enter a valid email address.');
      return;
    }
    try {
      await requestPasswordReset(resetEmail);
      setResetOpen(false);
      setResetEmail('');
    } catch (err: any) {
      toast.error(err.message || 'Unable to send reset email.');
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC] dark:bg-slate-950">
      {/* Left branding panel */}
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#0F2547] p-10 text-white relative overflow-hidden">
        <div
          className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-indigo-500/25 blur-3xl"
          aria-hidden="true"
        />
        <Link to="/" className="relative z-10">
          <BrandLogo variant="light" />
        </Link>
        <div className="relative z-10 space-y-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100">
            <ShieldCheck className="w-3.5 h-3.5" /> Role-Based Secure Access
          </span>
          <h1 className="text-3xl font-bold leading-tight">
            One platform uniting citizens, municipal officers, and field crews.
          </h1>
          <p className="text-sm text-indigo-200 leading-relaxed">
            Sign in to be routed automatically to your authorized portal — Citizen Dashboard,
            Municipal Operations Overview, Department Queue, or Field Crew Tasks.
          </p>
          <div className="rounded-2xl border border-white/15 bg-white/5 p-4 text-xs text-indigo-100 space-y-1.5">
            <p className="font-semibold text-white">Security Guarantee</p>
            <p className="opacity-85">
              Self-registration strictly grants Citizen access. Municipal Administrator, Department
              Manager, and Field Worker roles are provisioned administratively.
            </p>
          </div>
        </div>
        <p className="relative z-10 text-xs text-indigo-300">
          CivicPulse · Hyderabad Pilot Demo
        </p>
      </div>

      {/* Right form panel */}
      <div className="lg:col-span-7 flex flex-col justify-center px-4 py-8 sm:px-10 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between">
            <Link to="/" className="lg:hidden">
              <BrandLogo />
            </Link>
            <div className="ml-auto flex items-center gap-2">
              <ThemeToggle />
            </div>
          </div>

          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Sign in to CivicPulse
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Don’t have a citizen account?{' '}
              <Link to="/register" className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                Register here
              </Link>
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                  {error}
                </div>
              )}

              <div>
                <Label htmlFor="login-email">Email address</Label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="login-password" className="mb-0">Password</Label>
                  <button
                    type="button"
                    onClick={() => setResetOpen(true)}
                    className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="pl-9 pr-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" size="lg" className="w-full" loading={busy}>
                Sign in <ArrowRight className="w-4 h-4" />
              </Button>
            </form>

            {/* Demo accounts quick access */}
            {isDemoMode && (
              <div className="mt-8 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/25">
                <div className="flex items-center justify-between mb-2.5">
                  <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" /> Local Demo Accounts
                  </p>
                  <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                    Password: <code className="font-mono font-bold">Demo@1234</code>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.role}
                      type="button"
                      disabled={busy}
                      onClick={() => quickDemoLogin(acc.email, acc.pass)}
                      className={cn(
                        'rounded-xl border border-white bg-white px-3 py-2 text-left shadow-sm hover:border-indigo-300 hover:bg-indigo-50/40 transition-all cursor-pointer dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700'
                      )}
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{acc.label}</p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {acc.email}
                      </p>
                    </button>
                  ))}
                </div>
                {supabaseEnvDetected && (
                  <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    Supabase environment variables detected, but live Auth/DB integration is not wired in this build — explicit Demo Mode remains active.
                  </p>
                )}
                <p className="mt-2.5 text-[10px] text-slate-500 dark:text-slate-400">
                  Evaluation only — local demo auth must never be used for production authorization.
                </p>
              </div>
            )}
          </motion.div>
        </div>
      </div>

      {/* Accessible Password reset modal */}
      <AccessibleModal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset password"
        subtitle="Password recovery email requires live Supabase Auth."
      >
        <form onSubmit={handleReset} className="space-y-3">
          <Input
            type="email"
            required
            placeholder="you@example.com"
            aria-label="Recovery email address"
            value={resetEmail}
            onChange={(e) => setResetEmail(e.target.value)}
          />
          <p className="text-[11px] text-slate-500">
            In Demo Mode no email is sent. Demo account password is <code className="font-mono font-semibold">Demo@1234</code>.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setResetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">Send link</Button>
          </div>
        </form>
      </AccessibleModal>
    </div>
  );
};
