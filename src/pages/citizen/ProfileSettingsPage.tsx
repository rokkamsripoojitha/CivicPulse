import React, { useState } from 'react';
import { Save, Shield, User } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTheme } from '@/contexts/ThemeContext';
import { HYDERABAD_LOCALITIES, LANGUAGE_LABELS } from '@/lib/constants';
import { Button, Card, Input, Label, Select } from '@/components/ui/primitives';
import type { SupportedLanguage } from '@/types/database';

export const ProfileSettingsPage: React.FC = () => {
  const { user, updateProfile } = useAuth();
  const { language, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [locality, setLocality] = useState(user?.locality || 'Gachibowli');
  const [prefLang, setPrefLang] = useState<SupportedLanguage>(user?.preferred_language || language);
  const [notifEnabled, setNotifEnabled] = useState(user?.notifications_enabled ?? true);
  const [alertsEnabled, setAlertsEnabled] = useState(user?.nearby_alerts_enabled ?? true);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({
        full_name: fullName,
        phone,
        locality,
        preferred_language: prefLang,
        notifications_enabled: notifEnabled,
        nearby_alerts_enabled: alertsEnabled,
      });
      setLanguage(prefLang);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Profile & Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Manage your language, theme, notification preferences, and privacy settings.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        <Card className="p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <User className="w-4 h-4 text-indigo-600" /> Personal Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Full name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div>
              <Label>Email (read-only)</Label>
              <Input value={user?.email || ''} disabled />
            </div>
            <div>
              <Label>Phone (optional)</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 ..." />
            </div>
            <div>
              <Label>Default Locality</Label>
              <Select value={locality} onChange={(e) => setLocality(e.target.value)}>
                {HYDERABAD_LOCALITIES.map((l) => (
                  <option key={l.name} value={l.name}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Appearance & Language</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Preferred Language</Label>
              <Select
                value={prefLang}
                onChange={(e) => setPrefLang(e.target.value as SupportedLanguage)}
              >
                {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code].native} ({LANGUAGE_LABELS[code].name})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Theme</Label>
              <Select value={theme} onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}>
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </Select>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="flex items-center justify-between text-sm cursor-pointer">
              <span className="text-slate-700 dark:text-slate-300">Status & resolution notifications</span>
              <input
                type="checkbox"
                checked={notifEnabled}
                onChange={(e) => setNotifEnabled(e.target.checked)}
                className="h-4 w-4 accent-indigo-600"
              />
            </label>
            <label className="flex items-center justify-between text-sm cursor-pointer">
              <span className="text-slate-700 dark:text-slate-300">Nearby civic issue alerts</span>
              <input
                type="checkbox"
                checked={alertsEnabled}
                onChange={(e) => setAlertsEnabled(e.target.checked)}
                className="h-4 w-4 accent-indigo-600"
              />
            </label>
          </div>
        </Card>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <span className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600 shrink-0" />
            Exact street addresses and contact info are masked from public complaint listings.
          </span>
        </div>

        <div className="flex justify-end">
          <Button type="submit" loading={saving}>
            <Save className="w-4 h-4" /> Save Preferences
          </Button>
        </div>
      </form>
    </div>
  );
};
