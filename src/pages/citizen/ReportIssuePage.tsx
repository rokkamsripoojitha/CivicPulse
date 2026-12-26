import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import {
  Camera,
  CheckCircle2,
  LocateFixed,
  MapPin,
  Sparkles,
  ThumbsUp,
  Upload,
  AlertTriangle,
  ArrowRight,
  Info,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { isDemoModeActive } from '@/lib/supabase';
import {
  APP_CONFIG,
  CATEGORIES,
  CATEGORY_MAP,
  HYDERABAD_LOCALITIES,
  LANGUAGE_LABELS,
  SEVERITY_META,
  getCategoryLabel,
} from '@/lib/constants';
import { analyzeImageAndReport, detectDuplicates } from '@/services/aiEngine';
import { createComplaint, toggleCommunityConfirmation } from '@/services/dataStore';
import { validateAndCompressImage, formatDistance, haversineDistanceMeters } from '@/lib/utils';
import type { ImageAnalysisResult } from '@/types/ai';
import type { IssueCategory, IssueSeverity, SupportedLanguage } from '@/types/database';
import { InteractiveMap } from '@/components/map/InteractiveMap';
import { CheckmarkDraw, SkeletonBox } from '@/components/motion/MotionPrimitives';
import { Button, Card, Input, Label, Select, Textarea } from '@/components/ui/primitives';
import { CategoryBadge, SeverityBadge } from '@/components/common/Badges';

const SAMPLE_PHOTOS = [
  { label: 'Pothole', url: '/images/pothole.jpg', desc: 'Deep pothole in asphalt road near junction causing hazard to two-wheelers.' },
  { label: 'Garbage', url: '/images/garbage.jpg', desc: 'Overflowing municipal dustbin with plastic waste spilling onto pavement.' },
  { label: 'Streetlight', url: '/images/streetlight.jpg', desc: 'Broken unlit streetlight pole causing dark road stretch after sunset.' },
  { label: 'Water Leak', url: '/images/water_leak.jpg', desc: 'Clean drinking water leaking continuously from cracked underground pipe.' },
  { label: 'Drainage', url: '/images/drainage.jpg', desc: 'Clogged roadside storm drain overflowing with stagnant water and leaves.' },
];

export const ReportIssuePage: React.FC = () => {
  const { user } = useAuth();
  const { complaints } = useData();
  const { language: uiLang, t, severityLabel } = useLanguage();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const [imageUrl, setImageUrl] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [filename, setFilename] = useState<string>('');
  const [reportLang, setReportLang] = useState<SupportedLanguage>(uiLang);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IssueCategory>('pothole');
  const [severity, setSeverity] = useState<IssueSeverity>('medium');
  const [locality, setLocality] = useState(user?.locality || 'Gachibowli');
  const [address, setAddress] = useState('Near Financial District Main Road, Gachibowli');
  const [coords, setCoords] = useState<[number, number]>([
    APP_CONFIG.defaultLat,
    APP_CONFIG.defaultLng,
  ]);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [aiResult, setAiResult] = useState<ImageAnalysisResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedNumber, setSubmittedNumber] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Live duplicate check whenever location/category/description change
  const duplicateMatches = useMemo(() => {
    if (!title && description.length < 10 && !imageUrl) return [];
    return detectDuplicates({
      category,
      title,
      description,
      latitude: coords[0],
      longitude: coords[1],
      existingComplaints: complaints,
      maxDistanceMeters: 1200,
    });
  }, [category, title, description, coords, complaints, imageUrl]);

  const runAiAnalysis = async (imgUrl?: string, descText?: string, fName?: string, loc?: string) => {
    setAnalyzing(true);
    try {
      // Brief visual polish so scanning animation & skeleton handoff are legible
      const [result] = await Promise.all([
        analyzeImageAndReport({
          imageDataUrl: imgUrl ?? imageUrl,
          mimeType,
          filename: fName ?? filename,
          description: descText ?? description,
          language: reportLang,
          locality: loc ?? locality,
        }),
        new Promise((r) => setTimeout(r, 950)),
      ]);
      setAiResult(result);
      setCategory(result.suggestedCategory);
      setSeverity(result.estimatedSeverity);
      if (!title.trim()) {
        setTitle(`${result.detectedIssue} in ${loc ?? locality}`.slice(0, 110));
      }
      toast.success('AI analysis complete — please review & confirm before submitting.');
    } catch (err: any) {
      toast.error(err.message || 'AI analysis failed; please choose category manually.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await validateAndCompressImage(file, 5, 1000);
      setImageUrl(processed.dataUrl);
      setMimeType(processed.mimeType);
      setFilename(file.name);
      setErrors((p) => ({ ...p, image: '' }));
      await runAiAnalysis(processed.dataUrl, description, file.name, locality);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const useSamplePhoto = async (sample: (typeof SAMPLE_PHOTOS)[number]) => {
    setImageUrl(sample.url);
    setFilename(`${sample.label.toLowerCase().replace(' ', '_')}.jpg`);
    setDescription(sample.desc);
    setTitle('');
    setErrors((p) => ({ ...p, image: '', description: '' }));
    await runAiAnalysis(sample.url, sample.desc, `${sample.label}.jpg`, locality);
  };

  const handleLocalitySelect = (name: string) => {
    setLocality(name);
    const found = HYDERABAD_LOCALITIES.find((l) => l.name === name);
    if (found) {
      setCoords([found.lat, found.lng]);
      setAddress(`${found.sensitiveLandmark}, ${found.name}`);
    }
  };

  const handleGps = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported in this browser.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords([pos.coords.latitude, pos.coords.longitude]);
        setAddress(
          `GPS Pin (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
        );
        setGpsLoading(false);
        toast.success('GPS coordinates captured with your permission.');
      },
      () => {
        setGpsLoading(false);
        toast.error('Location permission declined — you can click on the map to pin manually.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSupportExisting = async (complaintId: string, num: string) => {
    if (!user) return;
    try {
      await toggleCommunityConfirmation(user, complaintId, 'Confirmed via Report Issue duplicate detector.');
      toast.success(`You supported existing report ${num}! Thank you for avoiding duplicates.`);
      navigate('/citizen/nearby');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const nextErrors: Record<string, string> = {};
    if (!imageUrl) nextErrors.image = 'Please upload or capture a photograph of the issue.';
    if (title.trim().length < 5) nextErrors.title = 'Enter a short title (at least 5 characters).';
    if (description.trim().length < 10) nextErrors.description = 'Describe the issue (at least 10 characters).';
    if (!address.trim()) nextErrors.address = 'Provide a street or landmark address.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error('Please fix the highlighted fields.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createComplaint(user, {
        title,
        category,
        description,
        original_language: reportLang,
        translated_description_en: aiResult?.translatedEnglish,
        ai_summary: aiResult?.aiSummary,
        latitude: coords[0],
        longitude: coords[1],
        address,
        locality,
        severity,
        ai_confidence: aiResult?.confidence,
        ai_provider: aiResult?.provider || 'manual',
        image_url: imageUrl,
      });
      setSubmittedNumber(created.complaint_number);
      toast.success(`${created.complaint_number} submitted successfully!`);
    } catch (err: any) {
      toast.error(err.message || 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedNumber) {
    return (
      <Card className="mx-auto max-w-xl p-8 sm:p-10 text-center space-y-5 mt-6">
        <div className="flex justify-center">
          <CheckmarkDraw size={76} />
        </div>
        <div>
          <span className="inline-block rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 font-mono text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300">
            {submittedNumber}
          </span>
          <h1 className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">
            Report Submitted Successfully
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Your complaint has been analyzed, scored for priority, and routed to{' '}
            <strong>{CATEGORY_MAP[category].label}</strong> authorities. You will receive updates at
            every milestone.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Button onClick={() => navigate('/citizen/complaints')}>
            Track My Complaint <ArrowRight className="w-4 h-4" />
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setSubmittedNumber(null);
              setImageUrl('');
              setTitle('');
              setDescription('');
              setAiResult(null);
            }}
          >
            <RotateCcw className="w-4 h-4" /> Report Another
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('report.heading')}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {t('report.subtitle')}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Photo + AI Analysis + Details */}
        <div className="lg:col-span-7 space-y-5">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <Label className="mb-0 text-sm">{t('report.stepPhoto')} *</Label>
              <span className="text-[11px] text-slate-400">JPG, PNG, WebP · max 5 MB</span>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFile}
              className="hidden"
            />
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFile}
              className="hidden"
            />

            {!imageUrl ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileRef.current?.click();
                  }
                }}
                aria-label="Upload issue photograph"
                className="group flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center hover:border-indigo-500 hover:bg-indigo-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors cursor-pointer dark:border-slate-700 dark:bg-slate-900/70 dark:hover:border-indigo-400 dark:hover:bg-slate-800/80"
              >
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 group-hover:scale-105 transition-transform dark:bg-indigo-950/80 dark:text-indigo-300">
                  <Upload className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Click to upload issue photograph
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  JPG, PNG, or WebP up to 5 MB · or use your device camera
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2" onClick={(e) => e.stopPropagation()}>
                  <Button type="button" size="sm" variant="outline" onClick={() => cameraRef.current?.click()}>
                    <Camera className="w-3.5 h-3.5" /> Open Camera
                  </Button>
                </div>
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-900">
                <img
                  src={imageUrl}
                  alt="Uploaded civic issue preview"
                  className="h-60 w-full object-cover"
                />
                {/* Animated AI Scan Overlay */}
                {analyzing && (
                  <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-[2px] flex flex-col items-center justify-center text-white overflow-hidden">
                    <div className="absolute inset-x-0 h-1 bg-indigo-400 shadow-[0_0_20px_4px_rgba(99,102,241,0.9)] ai-scan-line" />
                    <Sparkles className="w-7 h-7 text-indigo-200 animate-pulse mb-2" />
                    <p className="text-sm font-semibold">Analyzing image &amp; report cues...</p>
                  </div>
                )}
                <div className="absolute top-3 right-3 flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => fileRef.current?.click()}
                  >
                    Replace
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setImageUrl('');
                      setAiResult(null);
                    }}
                    className="bg-white/95 dark:bg-slate-900/95"
                  >
                    Remove
                  </Button>
                </div>
              </div>
            )}

            {errors.image && <p className="text-xs text-red-600">{errors.image}</p>}

            {/* Quick demo sample photos for instant testing (Demo Mode only) */}
            {isDemoModeActive && (
              <div className="pt-1">
                <p className="text-[11px] font-medium text-slate-500 mb-2">
                  Or test instantly with a sample demo photo:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_PHOTOS.map((sp) => (
                    <button
                      key={sp.label}
                      type="button"
                      onClick={() => useSamplePhoto(sp)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Animated AI Analysis Result (Skeleton Handoff -> Rich Result) */}
          <AnimatePresence mode="wait">
            {analyzing ? (
              <motion.div
                key="skeleton"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="rounded-2xl border border-indigo-200 bg-white p-5 space-y-3 dark:border-indigo-900 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600">
                  <Sparkles className="w-4 h-4 animate-spin" /> {t('report.analyzing')}
                </div>
                <SkeletonBox className="h-4 w-2/3" />
                <SkeletonBox className="h-3 w-full" />
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <SkeletonBox className="h-8" />
                  <SkeletonBox className="h-8" />
                  <SkeletonBox className="h-8" />
                </div>
              </motion.div>
            ) : aiResult ? (
              <motion.div
                key="result"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 space-y-3 dark:border-indigo-900 dark:bg-indigo-950/30"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                    <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    {t('report.aiAssessment')}
                  </span>
                  <span
                    className={
                      aiResult.provider === 'gemini_edge'
                        ? 'rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300 tabular-nums'
                        : 'rounded-full bg-amber-50 border border-amber-300 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300 tabular-nums'
                    }
                  >
                    {aiResult.provider === 'gemini_edge' ? t('common.geminiEdge') : t('common.localFallback')} ·{' '}
                    {t('report.estConfidence', { pct: Math.round(aiResult.confidence * 100) })}
                  </span>
                </div>

                {aiResult.provider === 'local_fallback' && (
                  <div
                    role="status"
                    className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <strong>{t('report.fallbackUsed')}</strong>{' '}
                    {aiResult.fallbackSummary || 'Gemini Edge analysis was unavailable; advisory local engine used.'}
                  </div>
                )}

                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {aiResult.detectedIssue}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {aiResult.explanation}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <CategoryBadge category={aiResult.suggestedCategory} />
                  <SeverityBadge severity={aiResult.estimatedSeverity} />
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    → Dept: <strong>{aiResult.suggestedDepartmentCode}</strong>
                  </span>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 bg-white/80 rounded-xl p-2.5 border border-indigo-100 dark:bg-slate-900/70 dark:border-indigo-900/60">
                  <strong>{t('report.recommendedAction')}</strong> {aiResult.recommendedAction}
                </p>

                <p className="flex items-start gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{aiResult.caveat} You may override category or severity below.</span>
                </p>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* Details Form */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('report.stepDetails')}</h2>
              <Select
                value={reportLang}
                onChange={(e) => setReportLang(e.target.value as SupportedLanguage)}
                className="w-auto h-8 text-xs"
                aria-label="Report description language"
              >
                {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code].native}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="issue-title">{t('report.titleLabel')} *</Label>
              <Input
                id="issue-title"
                placeholder="e.g., Large pothole near KPHB Metro gate"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              {errors.title && <p className="mt-1 text-xs text-red-600">{errors.title}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label htmlFor="issue-desc" className="mb-0">{t('common.description')} *</Label>
                <button
                  type="button"
                  onClick={() => runAiAnalysis()}
                  disabled={!description.trim() && !imageUrl}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline disabled:opacity-40 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" /> {t('report.reAnalyze')}
                </button>
              </div>
              <Textarea
                id="issue-desc"
                rows={3}
                placeholder={t('report.descPlaceholder')}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              {errors.description && <p className="mt-1 text-xs text-red-600">{errors.description}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <Label htmlFor="issue-cat">Category (confirm or edit)</Label>
                <Select
                  id="issue-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as IssueCategory)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {getCategoryLabel(c.id, reportLang)}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="issue-sev">{t('report.severityLabel')}</Label>
                <Select
                  id="issue-sev"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
                >
                  {(Object.keys(SEVERITY_META) as IssueSeverity[]).map((sv) => (
                    <option key={sv} value={sv}>
                      {severityLabel(sv)}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </Card>
        </div>

        {/* Right Column: Location Picker + Duplicate Detection + Submit */}
        <div className="lg:col-span-5 space-y-5">
          <Card className="p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-indigo-600" /> {t('report.stepLocation')} *
              </h2>
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={gpsLoading}
                onClick={handleGps}
                className="shrink-0 whitespace-nowrap"
              >
                <LocateFixed className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> {t('report.useGps')}
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <div>
                <Label htmlFor="issue-loc">{t('report.localityLabel')}</Label>
                <Select
                  id="issue-loc"
                  value={locality}
                  onChange={(e) => handleLocalitySelect(e.target.value)}
                >
                  {HYDERABAD_LOCALITIES.map((l) => (
                    <option key={l.name} value={l.name}>
                      {l.name} ({l.zone})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="issue-addr">{t('report.addressLabel')} *</Label>
                <Input
                  id="issue-addr"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Near landmark, street name"
                />
                {errors.address && <p className="mt-1 text-xs text-red-600">{errors.address}</p>}
              </div>
            </div>

            <InteractiveMap
              pickerMode
              pickedLocation={coords}
              center={coords}
              zoom={14}
              height="260px"
              onPickLocation={(lat, lng) => {
                setCoords([lat, lng]);
                // Synchronize nearest Hyderabad locality & address text to moved pin
                let nearest = HYDERABAD_LOCALITIES[0];
                let minDist = Infinity;
                for (const loc of HYDERABAD_LOCALITIES) {
                  const d = haversineDistanceMeters(lat, lng, loc.lat, loc.lng);
                  if (d < minDist) {
                    minDist = d;
                    nearest = loc;
                  }
                }
                setLocality(nearest.name);
                setAddress(`Pinned location near ${nearest.name} (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
                toast.success(`Map pin moved — updated locality to ${nearest.name}.`);
              }}
            />
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Coordinates: {coords[0].toFixed(5)}, {coords[1].toFixed(5)} · Edit address above to add exact landmark details.
            </p>
          </Card>

          {/* Smart Duplicate Detection Warning */}
          {duplicateMatches.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 space-y-2.5 dark:border-amber-900 dark:bg-amber-950/30"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    Similar issue found nearby!
                  </p>
                  <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                    Would you like to support the existing complaint instead of creating a duplicate?
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {duplicateMatches.slice(0, 2).map((m) => (
                  <div
                    key={m.complaintId}
                    className="flex items-center gap-2.5 rounded-xl bg-white p-2.5 border border-amber-200/80 dark:bg-slate-900 dark:border-amber-900/60"
                  >
                    <img
                      src={m.imageUrl}
                      alt={m.title}
                      className="h-10 w-10 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                        {m.complaintNumber} · {m.title}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {formatDistance(m.distanceMeters)} away · {m.matchScore}% match · {m.confirmationCount} confirms
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleSupportExisting(m.complaintId, m.complaintNumber)}
                    >
                      <ThumbsUp className="w-3 h-3" /> Support
                    </Button>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* Submit CTA */}
          <Card className="p-5 space-y-3">
            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={submitting}
              disabled={analyzing || submitting}
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting
                ? t('report.submittingBtn')
                : analyzing
                  ? t('report.waitingAiBtn')
                  : t('report.submitBtn')}
            </Button>
            <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
              {t('report.privacyNote')}
            </p>
          </Card>
        </div>
      </form>
    </div>
  );
};
