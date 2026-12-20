import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, CheckCircle2, Lock, Mail, MapPin, Phone, User } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { HYDERABAD_LOCALITIES, LANGUAGE_LABELS } from '@/lib/constants';
import { BrandLogo } from '@/components/common/BrandLogo';
import { LanguageSwitcher, ThemeToggle } from '@/components/common/Controls';
import { Button, Input, Label, Select } from '@/components/ui/primitives';
import type { SupportedLanguage } from '@/types/database';

const registerSchema = z.object({
  fullName: z.string().min(2, 'Please enter your full name.'),
  email: z.string().email('Enter a valid email address.'),
  phone: z.string().optional(),
  locality: z.string().min(2, 'Select or enter your locality.'),
  preferredLanguage: z.enum(['en', 'hi', 'te']),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .regex(/[A-Z]/, 'Include at least one uppercase letter.')
    .regex(/[0-9]/, 'Include at least one number.'),
});

type RegisterValues = z.infer<typeof registerSchema>;

export const RegisterPage: React.FC = () => {
  const { register: signup } = useAuth();
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      locality: 'Gachibowli',
      preferredLanguage: language,
    },
  });

  const pwd = watch('password') || '';

  const onSubmit = async (values: RegisterValues) => {
    setServerError('');
    try {
      await signup({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
        phone: values.phone,
        locality: values.locality,
        preferredLanguage: values.preferredLanguage as SupportedLanguage,
      });
      navigate('/citizen', { replace: true });
    } catch (err: any) {
      setServerError(err.message || 'Registration failed.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4 dark:bg-slate-950">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between mb-6">
          <Link to="/">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>

        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t('auth.createCitizenAccount')}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {t('auth.registerSubtitle')}{' '}
          <Link to="/login" className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
            {t('auth.alreadyRegistered')}
          </Link>
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          {serverError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {serverError}
            </div>
          )}

          <div>
            <Label htmlFor="fullName">{t('auth.fullName')}</Label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input id="fullName" className="pl-9" placeholder="Ananya Reddy" {...register('fullName')} />
            </div>
            {errors.fullName && <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label htmlFor="reg-email">{t('auth.email')}</Label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input id="reg-email" type="email" className="pl-9" placeholder="you@email.com" {...register('email')} />
              </div>
              {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
            </div>
            <div>
              <Label htmlFor="phone">{t('auth.phoneOptional')}</Label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input id="phone" className="pl-9" placeholder="+91 98490 00000" {...register('phone')} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label htmlFor="locality">{t('common.locality')}</Label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Select id="locality" className="pl-9" {...register('locality')}>
                  {HYDERABAD_LOCALITIES.map((loc) => (
                    <option key={loc.name} value={loc.name}>
                      {loc.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="preferredLanguage">{t('auth.preferredLanguage')}</Label>
              <Select id="preferredLanguage" {...register('preferredLanguage')}>
                {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code].native} ({LANGUAGE_LABELS[code].name})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="reg-password">{t('auth.password')}</Label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                id="reg-password"
                type="password"
                className="pl-9"
                placeholder="Min 8 chars, 1 uppercase, 1 number"
                {...register('password')}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
              {[
                { ok: pwd.length >= 8, label: t('auth.pwdRuleChars') },
                { ok: /[A-Z]/.test(pwd), label: t('auth.pwdRuleUpper') },
                { ok: /[0-9]/.test(pwd), label: t('auth.pwdRuleNumber') },
              ].map((req) => (
                <span
                  key={req.label}
                  className={req.ok ? 'text-emerald-600 flex items-center gap-1' : 'text-slate-400 flex items-center gap-1'}
                >
                  <CheckCircle2 className="w-3 h-3" /> {req.label}
                </span>
              ))}
            </div>
            {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
          </div>

          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            {t('auth.createCitizenAccount')} <ArrowRight className="w-4 h-4" />
          </Button>
        </form>

        <p className="mt-4 text-center text-[11px] text-slate-400">
          {t('auth.citizenOnlyNote')}
        </p>
      </div>
    </div>
  );
};
