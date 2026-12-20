import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { HardHat, MapPin, Phone, Plus, Star, Mail } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  addWorker,
  scopeWorkersForAuthority,
  updateWorkerStatus,
} from '@/services/dataStore';
import { AccessibleModal } from '@/components/common/AccessibleModal';
import { Button, Card, Input, Label, Select } from '@/components/ui/primitives';
import { cn, getInitials } from '@/lib/utils';
import type { Worker } from '@/types/database';

export const WorkerManagement: React.FC = () => {
  const { user } = useAuth();
  const { workers: allWorkers, departments: allDepartments, complaints } = useData();
  const { t } = useLanguage();
  const workerStatusLabel = (s: Worker['status']) =>
    s === 'available' ? t('wrk.statusAvailable') : s === 'busy' ? t('wrk.statusBusy') : t('wrk.statusOffDuty');
  const workers = useMemo(
    () => (user ? scopeWorkersForAuthority(user, allWorkers) : []),
    [user, allWorkers]
  );
  const departments = useMemo(
    () =>
      user?.role === 'department_manager' && user.department_id
        ? allDepartments.filter((d) => d.id === user.department_id)
        : allDepartments,
    [user, allDepartments]
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [deptId, setDeptId] = useState(departments[0]?.id || 'dept-rdi');
  const [designation, setDesignation] = useState('Field Technician');
  const [zone, setZone] = useState('IT Corridor');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      await addWorker(user, {
        full_name: fullName,
        email,
        phone,
        department_id: deptId,
        designation,
        zone,
        status: 'available',
      });
      toast.success(t('wrk.addedToast', { name: fullName }));
      setModalOpen(false);
      setFullName('');
      setEmail('');
      setPhone('');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleStatusChange = async (w: Worker, status: Worker['status']) => {
    if (!user) return;
    try {
      await updateWorkerStatus(user, w.id, status);
      toast.success(t('wrk.statusToast', { name: w.full_name, status: workerStatusLabel(status) }));
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <HardHat className="w-6 h-6 text-indigo-600" /> {t('wrk.title')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('wrk.subtitle')}
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" /> {t('wrk.addBtn')}
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {workers.map((w) => {
          const dept = departments.find((d) => d.id === w.department_id);
          const activeTasks = complaints.filter(
            (c) => c.assigned_worker_id === w.id && !['resolved', 'withdrawn', 'rejected'].includes(c.status)
          ).length;

          return (
            <Card key={w.id} className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-white font-bold text-sm"
                    style={{ backgroundColor: dept?.color || '#4F46E5' }}
                  >
                    {getInitials(w.full_name)}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{w.full_name}</h3>
                    <p className="text-[11px] text-slate-500">{w.designation}</p>
                  </div>
                </div>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase',
                    w.status === 'available'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      : w.status === 'busy'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  )}
                >
                  {workerStatusLabel(w.status)}
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                <p className="font-semibold text-slate-800 dark:text-slate-200">{dept?.name || t('wrk.general')}</p>
                <p className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {w.zone}</p>
                <p className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5" /> {w.phone}</p>
                <p className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> {w.email}</p>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center dark:bg-slate-800/60">
                <div>
                  <p className="text-base font-bold text-indigo-600 tabular-nums">{activeTasks}</p>
                  <p className="text-[10px] text-slate-500">{t('wrk.active')}</p>
                </div>
                <div>
                  <p className="text-base font-bold text-emerald-600 tabular-nums">{w.completed_count}</p>
                  <p className="text-[10px] text-slate-500">{t('wrk.done')}</p>
                </div>
                <div>
                  <p className="text-base font-bold text-amber-500 tabular-nums inline-flex items-center gap-0.5">
                    <Star className="w-3 h-3 fill-amber-400" /> {w.avg_rating ? w.avg_rating.toFixed(1) : '—'}
                  </p>
                  <p className="text-[10px] text-slate-500">{t('wrk.rating')}</p>
                </div>
              </div>

              <Select
                className="h-8 text-xs"
                value={w.status}
                onChange={(e) => handleStatusChange(w, e.target.value as Worker['status'])}
                aria-label={t('wrk.statusAria', { name: w.full_name })}
              >
                <option value="available">{t('wrk.statusAvailable')}</option>
                <option value="busy">{t('wrk.statusBusy')}</option>
                <option value="off_duty">{t('wrk.statusOffDuty')}</option>
              </Select>
            </Card>
          );
        })}
      </div>

      {/* Accessible Add Worker Modal */}
      <AccessibleModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t('wrk.modalTitle')}
        subtitle={t('wrk.modalSub')}
      >
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <Label htmlFor="wrk-name">{t('wrk.fullName')}</Label>
            <Input id="wrk-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="wrk-email">{t('wrk.email')}</Label>
              <Input id="wrk-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="wrk-phone">{t('wrk.phone')}</Label>
              <Input id="wrk-phone" required value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="wrk-dept">{t('wrk.department')}</Label>
              <Select
                id="wrk-dept"
                value={departments.some((d) => d.id === deptId) ? deptId : departments[0]?.id || ''}
                onChange={(e) => setDeptId(e.target.value)}
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="wrk-zone">{t('wrk.zone')}</Label>
              <Input id="wrk-zone" value={zone} onChange={(e) => setZone(e.target.value)} required />
            </div>
          </div>
          <div>
            <Label htmlFor="wrk-desig">{t('wrk.designation')}</Label>
            <Input id="wrk-desig" value={designation} onChange={(e) => setDesignation(e.target.value)} required />
          </div>
          <p className="text-[11px] text-slate-500">
            {t('wrk.demoNote')}
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('wrk.addSubmit')}</Button>
          </div>
        </form>
      </AccessibleModal>
    </div>
  );
};
