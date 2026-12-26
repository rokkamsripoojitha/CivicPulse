import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CheckCircle2, MapPin, Search, ThumbsUp, Users, Eye } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toggleCommunityConfirmation } from '@/services/dataStore';
import { CATEGORIES, HYDERABAD_LOCALITIES, SEVERITY_META } from '@/lib/constants';
import { formatDistance, haversineDistanceMeters, maskAddressForPublic } from '@/lib/utils';
import { InteractiveMap, SeverityMapLegend } from '@/components/map/InteractiveMap';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { CategoryBadge, SeverityBadge, StatusBadge } from '@/components/common/Badges';
import { SafeImage } from '@/components/common/SafeImage';
import { EmptyState } from '@/components/common/Controls';
import { Button, Card, Input, Select } from '@/components/ui/primitives';
import type { Complaint, IssueCategory, IssueSeverity } from '@/types/database';

export const NearbyIssuesPage: React.FC = () => {
  const { user } = useAuth();
  const { complaints, confirmations } = useData();
  const { t, categoryLabel, severityLabel } = useLanguage();
  const [params] = useSearchParams();

  const [query, setQuery] = useState(params.get('q') || '');
  const [category, setCategory] = useState<'all' | IssueCategory>('all');
  const [severity, setSeverity] = useState<'all' | IssueSeverity>('all');
  const [centerName, setCenterName] = useState(user?.locality || 'Gachibowli');
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [confirmedState, setConfirmedState] = useState<Record<string, { confirmed: boolean; count: number }>>({});

  useEffect(() => {
    setConfirmedState({});
  }, [complaints, confirmations]);

  const centerMeta =
    HYDERABAD_LOCALITIES.find((l) => l.name === centerName) || HYDERABAD_LOCALITIES[2];

  const items = useMemo(() => {
    return complaints
      .filter((c) => c.status !== 'withdrawn' && c.status !== 'rejected')
      .map((c) => ({
        ...c,
        distance: haversineDistanceMeters(centerMeta.lat, centerMeta.lng, c.latitude, c.longitude),
      }))
      .filter((c) => {
        if (category !== 'all' && c.category !== category) return false;
        if (severity !== 'all' && c.severity !== severity) return false;
        if (
          query.trim() &&
          !`${c.title} ${c.locality} ${c.complaint_number} ${c.description}`
            .toLowerCase()
            .includes(query.toLowerCase())
        )
          return false;
        return true;
      })
      .sort((a, b) => a.distance - b.distance);
  }, [complaints, centerMeta, category, severity, query]);

  const handleConfirm = async (c: Complaint) => {
    if (!user || busyIds[c.id]) return;
    setBusyIds((prev) => ({ ...prev, [c.id]: true }));
    try {
      const res = await toggleCommunityConfirmation(user, c.id);
      setConfirmedState((prev) => ({
        ...prev,
        [c.id]: { confirmed: res.confirmed, count: res.count },
      }));
      toast.success(
        res.confirmed
          ? t('nearby.confirmedToast', { id: c.complaint_number, count: res.count })
          : t('nearby.removedToast')
      );
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update confirmation. Please try again.');
    } finally {
      setBusyIds((prev) => ({ ...prev, [c.id]: false }));
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('nearby.title')}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('nearby.subtitle')}
        </p>
      </div>

      {/* Filters */}
      <Card className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder={t('nearby.searchPlaceholder')}
            className="pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Select value={centerName} onChange={(e) => setCenterName(e.target.value)} aria-label={t('nearby.centerAria')}>
          {HYDERABAD_LOCALITIES.map((l) => (
            <option key={l.name} value={l.name}>
              {t('nearby.nearPrefix', { name: l.name })}
            </option>
          ))}
        </Select>
        <Select
          value={category}
          onChange={(e) => setCategory(e.target.value as 'all' | IssueCategory)}
          aria-label={t('nearby.filterCategoryAria')}
        >
          <option value="all">{t('nearby.allCategories')}</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {categoryLabel(c.id)}
            </option>
          ))}
        </Select>
        <Select
          value={severity}
          onChange={(e) => setSeverity(e.target.value as 'all' | IssueSeverity)}
          aria-label={t('nearby.filterSeverityAria')}
        >
          <option value="all">{t('nearby.allSeverities')}</option>
          {(Object.keys(SEVERITY_META) as IssueSeverity[]).map((sv) => (
            <option key={sv} value={sv}>
              {severityLabel(sv)}
            </option>
          ))}
        </Select>
      </Card>

      <div className="space-y-2">
        <InteractiveMap
          complaints={items}
          center={[centerMeta.lat, centerMeta.lng]}
          zoom={12}
          height="380px"
          showClusters={true}
          colorMode="severity"
          selectedId={selected?.id}
          onSelectComplaint={(c) => setSelected(c)}
        />
        <SeverityMapLegend className="px-1" />
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<MapPin className="w-6 h-6" />}
          title={t('nearby.emptyTitle')}
          description={t('nearby.emptyDesc')}
        />
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((c) => {
          const override = confirmedState[c.id];
          const confirmedByMe = override
            ? override.confirmed
            : confirmations.some((cf) => cf.complaint_id === c.id && cf.user_id === user?.id);
          const displayCount = override ? override.count : c.confirmation_count;
          const isBusy = Boolean(busyIds[c.id]);
          return (
            <Card key={c.id} className="p-4 flex gap-3.5 cp-card-hover">
              <SafeImage
                src={c.image_url}
                alt={c.title}
                className="h-24 w-28 shrink-0 rounded-xl object-cover border border-slate-200 dark:border-[#1E2B4A]"
              />
              <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5145F5] dark:text-[#818CF8]">
                      <MapPin className="w-3 h-3" /> {t('nearby.away', { distance: formatDistance(c.distance) })}
                    </span>
                    <SeverityBadge severity={c.severity} />
                  </div>
                  <h3
                    onClick={() => setSelected(c)}
                    className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1 cursor-pointer hover:text-[#5145F5] dark:hover:text-[#818CF8]"
                  >
                    {c.title}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#A1AFC5] truncate mt-0.5">
                    {maskAddressForPublic(c.address, c.locality)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <CategoryBadge category={c.category} compact />
                    <StatusBadge status={c.status} />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setSelected(c)} aria-label={`Inspect ${c.complaint_number}`}>
                      <Eye className="w-3.5 h-3.5" />
                    </Button>
                    {c.status !== 'resolved' && (
                      <Button
                        size="sm"
                        loading={isBusy}
                        disabled={!user || isBusy}
                        aria-pressed={confirmedByMe}
                        variant={confirmedByMe ? 'success' : 'outline'}
                        onClick={() => handleConfirm(c)}
                      >
                        {confirmedByMe ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <ThumbsUp className="w-3 h-3" />
                        )}
                        <span>{confirmedByMe ? t('community.confirmed') : t('community.confirm')}</span>
                        <span className="tabular-nums opacity-85">({displayCount})</span>
                      </Button>
                    )}
                    {c.status === 'resolved' && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#A1AFC5] tabular-nums">
                        <Users className="w-3 h-3" /> {displayCount}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      )}

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
