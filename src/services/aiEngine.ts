import {
  CATEGORY_MAP,
  HYDERABAD_LOCALITIES,
  SEVERITY_META,
} from '@/lib/constants';
import { isEdgeAiEnabled, supabase, supabaseProjectOrigin } from '@/lib/supabase';
import { haversineDistanceMeters, textSimilarity } from '@/lib/utils';
import type {
  AiFallbackReason,
  DuplicateMatch,
  HotspotCluster,
  ImageAnalysisResult,
  PriorityResult,
  ResolutionVerificationResult,
} from '@/types/ai';
import type {
  Complaint,
  IssueCategory,
  IssueSeverity,
  PriorityFactor,
  SupportedLanguage,
} from '@/types/database';

/** Known sensitive public sites around Hyderabad for explainable proximity scoring */
const SENSITIVE_SITES = [
  { name: 'KPHB Government School', lat: 17.4861, lng: 78.4148, type: 'School' },
  { name: 'Continental Hospital', lat: 17.4193, lng: 78.3422, type: 'Hospital' },
  { name: 'Gandhi Hospital', lat: 17.4241, lng: 78.5042, type: 'Hospital' },
  { name: 'Ameerpet Metro Interchange', lat: 17.4357, lng: 78.4446, type: 'Transit Hub' },
  { name: 'Kamineni Hospital', lat: 17.3498, lng: 78.5567, type: 'Hospital' },
  { name: 'Chirec Public School', lat: 17.4628, lng: 78.3526, type: 'School' },
  { name: 'HITEC City Metro Station', lat: 17.4487, lng: 78.3832, type: 'Transit Hub' },
  { name: 'Miyapur Primary Health Center', lat: 17.4959, lng: 78.3629, type: 'Clinic' },
];

const KEYWORD_RULES: {
  category: IssueCategory;
  keywords: string[];
  defaultSeverity: IssueSeverity;
  issueName: string;
  action: string;
}[] = [
  {
    category: 'pothole',
    keywords: [
      'pothole', 'pot hole', 'crater', 'broken road', 'damaged road', 'asphalt', 'crack', 'bump', 'uneven',
      'गड्ढा', 'गड्ढे', 'सड़क', 'टूटी सड़क', 'खराब सड़क',
      'గుంత', 'గుంతలు', 'రోడ్డు', 'పగిలిన రోడ్డు', 'రోడ్డు నష్టం',
    ],
    defaultSeverity: 'high',
    issueName: 'Road surface pothole / asphalt damage',
    action: 'Dispatch Roads & Infrastructure crew for cold/hot mix patching and temporary hazard cone placement.',
  },
  {
    category: 'garbage',
    keywords: [
      'garbage', 'trash', 'waste', 'dustbin', 'bin', 'overflow', 'dump', 'litter', 'smell', 'sanitation', 'rubbish',
      'कचरा', 'कूड़ा', 'डस्टबिन', 'गंदगी', 'बदबू',
      'చెత్త', 'చెత్తకుప్ప', 'దుర్వాసన', 'పారిశుధ్యం', 'డస్ట్‌బిన్',
    ],
    defaultSeverity: 'medium',
    issueName: 'Overflowing waste / garbage accumulation',
    action: 'Schedule Sanitation compactor clearance and disinfect the surrounding bin pad.',
  },
  {
    category: 'streetlight',
    keywords: [
      'streetlight', 'street light', 'lamp', 'dark', 'bulb', 'led', 'flicker', 'unlit', 'electric', 'pole',
      'स्ट्रीटलाइट', 'बत्ती', 'अंधेरा', 'लाइट', 'खंभा',
      'వీధి దీపం', 'లైటు', 'చీకటి', 'స్తంభం', 'దీపాలు',
    ],
    defaultSeverity: 'high',
    issueName: 'Non-functional streetlight / dark corridor',
    action: 'Assign Electrical Maintenance technician to inspect feeder box, wiring, and LED luminaire.',
  },
  {
    category: 'water_leakage',
    keywords: [
      'water leak', 'leakage', 'pipeline', 'pipe', 'burst', 'valve', 'wasting', 'drinking water', 'flood',
      'पानी', 'रिसाव', 'पाइप', 'लीक', 'नल',
      'నీటి లీకేజీ', 'నీరు', 'పైపు', 'లీక్', 'నీళ్ల',
    ],
    defaultSeverity: 'high',
    issueName: 'Water pipeline leakage / wastage',
    action: 'Alert Water Supply emergency team to isolate the affected valve and repair the damaged joint.',
  },
  {
    category: 'drainage',
    keywords: [
      'drain', 'drainage', 'sewage', 'manhole', 'clog', 'blocked', 'stagnant', 'gutter', 'overflowing drain', 'waterlogging',
      'नाली', 'जलभराव', 'सीवर', 'मैनहोल', 'बंद नाली',
      'డ్రైనేజీ', 'మురుగు', 'మ్యాన్‌హోల్', 'కాలువ', 'నిలిచిన నీరు',
    ],
    defaultSeverity: 'critical',
    issueName: 'Blocked storm drain / open manhole hazard',
    action: 'Dispatch Drainage jetting vehicle immediately and barricade any open manhole cover.',
  },
  {
    category: 'infrastructure',
    keywords: [
      'footpath', 'sidewalk', 'railing', 'bench', 'bus stop', 'shelter', 'bridge', 'wall', 'signboard', 'park',
      'फुटपाथ', 'बेंच', 'बस स्टॉप', 'पार्क', 'दीवार',
      'ఫుట్‌పాత్', 'బస్సు స్టాప్', 'పార్క్', 'గోడ', 'రెయిలింగ్',
    ],
    defaultSeverity: 'medium',
    issueName: 'Damaged public infrastructure fixture',
    action: 'Conduct structural safety check and schedule repair under civic infrastructure maintenance.',
  },
];

const SEVERITY_BOOST_WORDS = [
  'accident', 'danger', 'urgent', 'emergency', 'child', 'children', 'school', 'hospital',
  'open manhole', 'deep', 'severe', 'major', 'blocked completely', 'live wire', 'injury', 'crash',
  'खतरनाक', 'आपात', 'तुरंत', 'दुर्घटना', 'ప్రమాదం', 'అత్యవసరం', 'లోతైన', 'హాస్పిటల్', 'పాఠశాల',
];

/** Quick dictionary-style translation hint for demo fallback when Hindi/Telugu text is entered */
export function translateDescriptionToEnglish(text: string, lang: SupportedLanguage): string | undefined {
  if (lang === 'en' || !text.trim()) return undefined;
  const matched = KEYWORD_RULES.filter((r) =>
    r.keywords.some((kw) => text.toLowerCase().includes(kw.toLowerCase()))
  );
  const label = matched.length ? matched.map((m) => m.issueName).join(', ') : 'civic issue';
  const langName = lang === 'hi' ? 'Hindi' : 'Telugu';
  return `[Auto-summary from ${langName} report — fallback translator] Citizen reported: ${label}. Original: "${text.slice(0, 140)}${text.length > 140 ? '...' : ''}"`;
}

/** Extract real visual signals from an image URL/dataUrl using HTML Canvas */
async function extractImageSignals(imageUrl?: string): Promise<ImageAnalysisResult['imageSignals']> {
  if (!imageUrl || typeof document === 'undefined') return undefined;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(undefined);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0, gSum = 0, bSum = 0, lumSum = 0, lumSqSum = 0;
        const count = size * size;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          rSum += r; gSum += g; bSum += b;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          lumSum += lum;
          lumSqSum += lum * lum;
        }
        const meanR = rSum / count;
        const meanG = gSum / count;
        const meanB = bSum / count;
        const brightness = lumSum / count;
        const variance = Math.max(0, lumSqSum / count - brightness * brightness);
        const contrast = Math.sqrt(variance);

        let dominantTone = 'neutral grey (road/concrete)';
        if (brightness < 75) dominantTone = 'low-light / dusk scene';
        else if (meanB > meanR + 12 && meanB > meanG + 6) dominantTone = 'cool blue/reflective (sky/water)';
        else if (meanG > meanR + 10 && meanG > meanB + 6) dominantTone = 'greenish tone (vegetation/bin)';
        else if (meanR > meanB + 22 && meanG > meanB + 12) dominantTone = 'warm earthy/yellow tone';

        resolve({
          brightness: Math.round(brightness),
          contrast: Math.round(contrast),
          dominantTone,
          aspectRatio: `${img.naturalWidth}:${img.naturalHeight}`,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = imageUrl;
  });
}

/**
 * Analyze an uploaded photo and description.
 * Uses secure Supabase Edge Function (Gemini Vision) when configured,
 * and falls back transparently to local canvas + multilingual keyword analysis.
 */
const VALID_ISSUE_CATEGORIES = new Set<IssueCategory>([
  'garbage',
  'pothole',
  'streetlight',
  'water_leakage',
  'drainage',
  'infrastructure',
  'other',
]);
const VALID_ISSUE_SEVERITIES = new Set<IssueSeverity>(['low', 'medium', 'high', 'critical']);
const EDGE_ANALYZE_TIMEOUT_MS = 35_000;

const FALLBACK_REASON_LABELS: Record<AiFallbackReason, string> = {
  edge_ai_disabled: 'Cloud Gemini AI is disabled in this environment; using local advisory engine.',
  timeout: 'Cloud Gemini AI timed out (>35s); using local advisory engine.',
  upstream_unavailable: 'Cloud Gemini AI was temporarily unavailable; using local advisory engine.',
  auth_error: 'Your session could not be verified for Cloud Gemini AI; please sign in again.',
  http_error: 'Cloud Gemini AI returned an error response; using local advisory engine.',
  invalid_response: 'Cloud Gemini AI returned an incomplete response; using local advisory engine.',
  network_error: 'Could not reach Cloud Gemini AI; using local advisory engine.',
};

function sanitizeFallbackReasonFromError(err: unknown): AiFallbackReason {
  if (!err || typeof err !== 'object') return 'network_error';
  const maybeErr = err as { name?: string; message?: string; context?: { status?: number } };
  const status = typeof maybeErr.context?.status === 'number' ? maybeErr.context.status : undefined;
  if (status === 401 || status === 403) return 'auth_error';
  if (status === 502 || status === 503 || status === 504) return 'upstream_unavailable';
  if (status && status >= 400) return 'http_error';
  if (maybeErr.name === 'AbortError' || /timeout/i.test(maybeErr.message || '')) return 'timeout';
  return 'network_error';
}

export async function analyzeImageAndReport(params: {
  imageDataUrl?: string;
  mimeType?: string;
  filename?: string;
  description: string;
  language: SupportedLanguage;
  locality?: string;
}): Promise<ImageAnalysisResult> {
  const { imageDataUrl, mimeType, filename = '', description, language, locality } = params;
  let fallbackReason: AiFallbackReason = 'edge_ai_disabled';

  // Attempt secure Edge Function first if configured
  if (isEdgeAiEnabled && supabase) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const base64 = imageDataUrl?.startsWith('data:') && imageDataUrl.includes(',')
        ? imageDataUrl.split(',')[1]
        : undefined;
      const resolvedMime =
        mimeType ||
        (imageDataUrl?.startsWith('data:') ? imageDataUrl.slice(5, imageDataUrl.indexOf(';')) : undefined);

      const invokePromise = supabase.functions.invoke('ai-analyze', {
        body: { imageBase64: base64, mimeType: resolvedMime, description, language },
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'AbortError' })), EDGE_ANALYZE_TIMEOUT_MS);
      });

      const { data, error } = await Promise.race([invokePromise, timeoutPromise]);
      if (error) {
        fallbackReason = sanitizeFallbackReasonFromError(error);
        console.warn(`[CivicPulse AI] ai-analyze fell back to local engine (reason=${fallbackReason}).`);
      } else if (data?.fallbackRequired) {
        fallbackReason = 'upstream_unavailable';
        console.warn(`[CivicPulse AI] ai-analyze requested local fallback (reason=${fallbackReason}).`);
      } else if (data && VALID_ISSUE_CATEGORIES.has(data.suggestedCategory)) {
        const category = data.suggestedCategory as IssueCategory;
        const severity: IssueSeverity = VALID_ISSUE_SEVERITIES.has(data.estimatedSeverity)
          ? (data.estimatedSeverity as IssueSeverity)
          : 'medium';
        const rawConf = Number(data.confidence);
        const confidence = Number.isFinite(rawConf) ? Math.min(1, Math.max(0, rawConf)) : 0.78;
        return {
          detectedIssue: typeof data.detectedIssue === 'string' && data.detectedIssue.trim()
            ? data.detectedIssue.trim()
            : 'Detected Civic Issue',
          suggestedCategory: category,
          estimatedSeverity: severity,
          confidence,
          explanation: typeof data.explanation === 'string' && data.explanation.trim()
            ? data.explanation.trim()
            : 'Analyzed by Gemini Vision via secure Edge Function.',
          recommendedAction: typeof data.recommendedAction === 'string' && data.recommendedAction.trim()
            ? data.recommendedAction.trim()
            : 'Assign to the corresponding municipal team.',
          suggestedDepartmentCode:
            typeof data.suggestedDepartmentCode === 'string' && data.suggestedDepartmentCode.trim()
              ? data.suggestedDepartmentCode.trim()
              : CATEGORY_MAP[category]?.departmentCode || 'GEN',
          aiSummary:
            typeof data.aiSummary === 'string' && data.aiSummary.trim()
              ? data.aiSummary.trim()
              : description.slice(0, 120),
          translatedEnglish: typeof data.translatedEnglish === 'string' ? data.translatedEnglish : undefined,
          provider: 'gemini_edge',
          caveat: 'AI-generated estimate via Gemini — please confirm details before submitting.',
        };
      } else {
        fallbackReason = 'invalid_response';
        console.warn(`[CivicPulse AI] ai-analyze returned invalid schema (reason=${fallbackReason}).`);
      }
    } catch (err) {
      fallbackReason = sanitizeFallbackReasonFromError(err);
      console.warn(`[CivicPulse AI] ai-analyze exception (reason=${fallbackReason}).`);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const fallbackSummary = FALLBACK_REASON_LABELS[fallbackReason];

  // Local intelligent fallback (clearly labeled)
  const imageSignals = await extractImageSignals(imageDataUrl);
  const combined = `${description} ${filename}`.toLowerCase();

  let bestRule = KEYWORD_RULES[0];
  let bestScore = 0;

  for (const rule of KEYWORD_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (combined.includes(kw.toLowerCase())) score += kw.includes(' ') ? 3 : 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  // Infer subtle cues from real image luminance/color if text is sparse
  let inferredFromImage = false;
  if (bestScore === 0 && imageSignals) {
    inferredFromImage = true;
    if (imageSignals.brightness < 82) {
      bestRule = KEYWORD_RULES.find((r) => r.category === 'streetlight')!;
    } else if (imageSignals.dominantTone.includes('greenish')) {
      bestRule = KEYWORD_RULES.find((r) => r.category === 'garbage')!;
    } else if (imageSignals.dominantTone.includes('blue')) {
      bestRule = KEYWORD_RULES.find((r) => r.category === 'water_leakage')!;
    } else if (imageSignals.contrast > 62) {
      bestRule = KEYWORD_RULES.find((r) => r.category === 'pothole')!;
    } else {
      bestRule = KEYWORD_RULES.find((r) => r.category === 'drainage')!;
    }
  } else if (bestScore === 0) {
    return {
      detectedIssue: 'General Civic Issue (Manual Selection Recommended)',
      suggestedCategory: 'other',
      estimatedSeverity: 'medium',
      confidence: 0.42,
      explanation: 'Insufficient text or visual cues to classify confidently. Please select the best-matching category below.',
      recommendedAction: 'Route to General Maintenance or reassign after citizen confirms category.',
      suggestedDepartmentCode: 'GEN',
      aiSummary: description ? description.slice(0, 120) : 'Civic issue reported with photo — awaiting category confirmation.',
      translatedEnglish: translateDescriptionToEnglish(description, language),
      provider: 'local_fallback',
      fallbackReason,
      fallbackSummary,
      caveat: `${fallbackSummary} Verify before submitting.`,
      imageSignals,
    };
  }

  // Determine severity
  let estimatedSeverity: IssueSeverity = bestRule.defaultSeverity;
  const hasUrgentWord = SEVERITY_BOOST_WORDS.some((w) => combined.includes(w.toLowerCase()));
  if (hasUrgentWord) {
    estimatedSeverity =
      estimatedSeverity === 'low' ? 'medium' : estimatedSeverity === 'medium' ? 'high' : 'critical';
  } else if (description.length < 25 && !inferredFromImage && estimatedSeverity === 'high') {
    estimatedSeverity = 'medium';
  }

  const confidence = inferredFromImage
    ? 0.56
    : Math.min(0.89, Number((0.64 + bestScore * 0.06).toFixed(2)));

  const deptCode = CATEGORY_MAP[bestRule.category].departmentCode;
  const translatedEnglish = translateDescriptionToEnglish(description, language);

  const signalNote = imageSignals
    ? ` Photo signals inspected (${imageSignals.width}×${imageSignals.height}px, brightness ${imageSignals.brightness}/255, ${imageSignals.dominantTone}).`
    : '';

  const explanation = inferredFromImage
    ? `No strong keywords found yet — inferred tentative category from image luminance/color cues.${signalNote} Please review and correct if needed.`
    : `Matched report cues suggesting ${bestRule.issueName.toLowerCase()} with ${estimatedSeverity} estimated severity.${signalNote}`;

  const locLabel = locality ? ` in ${locality}` : '';

  return {
    detectedIssue: bestRule.issueName,
    suggestedCategory: bestRule.category,
    estimatedSeverity,
    confidence,
    explanation,
    recommendedAction: bestRule.action,
    suggestedDepartmentCode: deptCode,
    aiSummary: `${bestRule.issueName}${locLabel} — estimated ${estimatedSeverity} priority. ${bestRule.action}`,
    translatedEnglish,
    provider: 'local_fallback',
    fallbackReason,
    fallbackSummary,
    caveat: `${fallbackSummary} AI predictions are advisory — please confirm before submitting.`,
    imageSignals,
  };
}

/**
 * Explainable Priority Scoring Engine (0 - 100)
 */
export function calculatePriority(params: {
  severity: IssueSeverity;
  category: IssueCategory;
  latitude: number;
  longitude: number;
  confirmationCount: number;
  createdAt: string;
  recurrenceCount?: number;
  affectedEstimate?: number;
}): PriorityResult {
  const {
    severity,
    category,
    latitude,
    longitude,
    confirmationCount,
    createdAt,
    recurrenceCount = 0,
    affectedEstimate = 15,
  } = params;

  // 1. Severity weight (0–32)
  const sevPoints = Math.round((SEVERITY_META[severity].weight / 40) * 32);

  // 2. Public safety impact by category (0–18)
  const safetyMap: Record<IssueCategory, { pts: number; why: string }> = {
    drainage: { pts: 18, why: 'Flooding, health & open-manhole fall risk' },
    pothole: { pts: 16, why: 'Direct road-traffic & two-wheeler accident hazard' },
    streetlight: { pts: 14, why: 'Nighttime pedestrian & road-safety risk' },
    water_leakage: { pts: 13, why: 'Resource wastage & road slipperiness' },
    infrastructure: { pts: 11, why: 'Pedestrian accessibility & structural safety' },
    garbage: { pts: 10, why: 'Sanitation & vector-borne health impact' },
    other: { pts: 7, why: 'General civic inconvenience' },
  };
  const safety = safetyMap[category] || safetyMap.other;

  // 3. Proximity to sensitive public places (0–15)
  let nearestSite: (typeof SENSITIVE_SITES)[number] | undefined;
  let nearestDist = Infinity;
  for (const s of SENSITIVE_SITES) {
    const d = haversineDistanceMeters(latitude, longitude, s.lat, s.lng);
    if (d < nearestDist) {
      nearestDist = d;
      nearestSite = s;
    }
  }
  let proxPts = 3;
  let proxReason = 'Standard residential/commercial zone';
  if (nearestSite && nearestDist <= 350) {
    proxPts = 15;
    proxReason = `${Math.round(nearestDist)}m from ${nearestSite.name} (${nearestSite.type})`;
  } else if (nearestSite && nearestDist <= 900) {
    proxPts = 11;
    proxReason = `${Math.round(nearestDist)}m from ${nearestSite.name} (${nearestSite.type})`;
  } else if (nearestSite && nearestDist <= 1800) {
    proxPts = 7;
    proxReason = `${(nearestDist / 1000).toFixed(1)} km from ${nearestSite.name}`;
  }

  // 4. Community confirmations (0–15)
  const confPts = Math.min(15, confirmationCount * 2.5);
  const confReason =
    confirmationCount > 0
      ? `${confirmationCount} neighbor confirmation${confirmationCount === 1 ? '' : 's'} verify persistence`
      : 'Single report so far (awaiting community verification)';

  // 5. Duration unresolved (0–12)
  const ageDays = Math.max(0, (Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60 * 24));
  const agePts = Math.min(12, Math.round(ageDays * 1.4));
  const ageReason =
    ageDays >= 1 ? `Open for ${Math.floor(ageDays)} day${Math.floor(ageDays) === 1 ? '' : 's'}` : 'Recently submitted (<24h)';

  // 6. Recurrence / hotspot boost (0–8)
  const recPts = Math.min(8, recurrenceCount * 3);
  const recReason =
    recurrenceCount > 0
      ? `${recurrenceCount} similar historical issue${recurrenceCount === 1 ? '' : 's'} nearby`
      : 'No recent cluster recurrence detected';

  const rawScore = sevPoints + safety.pts + proxPts + Math.round(confPts) + agePts + recPts;
  // Tiny bounded boost if many people estimated affected
  const score = Math.max(8, Math.min(100, rawScore + (affectedEstimate >= 100 ? 2 : 0)));

  const level: PriorityResult['level'] =
    score >= 80 ? 'critical' : score >= 60 ? 'high' : score >= 38 ? 'medium' : 'low';

  const factors: PriorityFactor[] = [
    { label: 'Severity Level', points: sevPoints, maxPoints: 32, reason: `${SEVERITY_META[severity].label} reported/AI severity` },
    { label: 'Public Safety Impact', points: safety.pts, maxPoints: 18, reason: safety.why },
    { label: 'Sensitive Site Proximity', points: proxPts, maxPoints: 15, reason: proxReason },
    { label: 'Community Confirmations', points: Math.round(confPts), maxPoints: 15, reason: confReason },
    { label: 'Unresolved Duration', points: agePts, maxPoints: 12, reason: ageReason },
    { label: 'Recurrence Pattern', points: recPts, maxPoints: 8, reason: recReason },
  ];

  const topReasons = [...factors]
    .sort((a, b) => b.points / b.maxPoints - a.points / a.maxPoints)
    .slice(0, 2)
    .map((f) => f.label.toLowerCase())
    .join(' & ');

  return {
    score,
    level,
    reason: `Scored ${score}/100 (${level.toUpperCase()}) primarily driven by ${topReasons}. ${nearestSite && nearestDist <= 1200 ? proxReason + '.' : ''}`.trim(),
    factors,
    nearbySensitivePlace: nearestSite && nearestDist <= 1800 ? nearestSite.name : undefined,
  };
}

/**
 * Duplicate Complaint Detection
 * Compares proximity, category, text similarity, and recency.
 */
export function detectDuplicates(params: {
  category: IssueCategory;
  description: string;
  title?: string;
  latitude: number;
  longitude: number;
  existingComplaints: Complaint[];
  maxDistanceMeters?: number;
}): DuplicateMatch[] {
  const {
    category,
    description,
    title = '',
    latitude,
    longitude,
    existingComplaints,
    maxDistanceMeters = 1200,
  } = params;

  const queryText = `${title} ${description}`.trim();
  const now = Date.now();
  const matches: DuplicateMatch[] = [];

  for (const c of existingComplaints) {
    if (c.status === 'resolved' || c.status === 'withdrawn' || c.status === 'rejected') continue;
    const distance = haversineDistanceMeters(latitude, longitude, c.latitude, c.longitude);
    if (distance > maxDistanceMeters) continue;

    const categoryMatch = c.category === category;
    const sim = textSimilarity(queryText, `${c.title} ${c.description}`);
    const daysApart = Math.max(0, (now - new Date(c.created_at).getTime()) / (1000 * 60 * 60 * 24));
    const recencyScore = Math.max(0, 1 - daysApart / 45);
    const proximityScore = Math.max(0, 1 - distance / maxDistanceMeters);

    const matchScore = Math.round(
      (categoryMatch ? 40 : 0) + proximityScore * 32 + sim * 20 + recencyScore * 8
    );

    if ((categoryMatch && distance <= 800) || matchScore >= 52) {
      const reasons: string[] = [];
      if (categoryMatch) reasons.push('same category');
      reasons.push(`${Math.round(distance)}m away`);
      if (sim > 0.15) reasons.push(`${Math.round(sim * 100)}% text match`);

      matches.push({
        complaintId: c.id,
        complaintNumber: c.complaint_number,
        title: c.title,
        category: c.category,
        locality: c.locality,
        distanceMeters: Math.round(distance),
        textSimilarity: Number(sim.toFixed(2)),
        matchScore,
        confirmationCount: c.confirmation_count,
        status: c.status,
        imageUrl: c.image_url,
        createdAt: c.created_at,
        reason: `Potential match: ${reasons.join(', ')}`,
      });
    }
  }

  return matches.sort((a, b) => b.matchScore - a.matchScore).slice(0, 4);
}

/** Sample RGB + luminance fingerprint from image for local visual comparison */
async function getImageFingerprint(url: string): Promise<{ hist: number[]; avgLum: number; edges: number } | null> {
  if (typeof document === 'undefined' || !url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        // 8-bin normalized RGB histogram (24 bins)
        const hist = new Array(24).fill(0);
        let lumSum = 0;
        let prevLum = 0;
        let edgeSum = 0;
        const count = size * size;
        for (let i = 0; i < data.length; i += 4) {
          hist[Math.floor(data[i] / 32)]++;
          hist[8 + Math.floor(data[i + 1] / 32)]++;
          hist[16 + Math.floor(data[i + 2] / 32)]++;
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          lumSum += lum;
          if (i > 0) edgeSum += Math.abs(lum - prevLum);
          prevLum = lum;
        }
        resolve({
          hist: hist.map((v) => v / count),
          avgLum: lumSum / count,
          edges: edgeSum / count,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const ALLOWED_VERIFY_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_VERIFY_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_SIGNED_STORAGE_PATH = /^\/storage\/v1\/object\/sign\/(complaint-images|resolution-evidence)\/.+/;
const ALLOWED_ASSESSMENT_STATUSES = new Set([
  'likely_improved',
  'uncertain_manual_review',
  'issue_persists',
  'unrelated_image',
]);

export interface EncodedVerifyImage {
  base64: string;
  mimeType: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * Strictly validates that an HTTPS URL is an authorized signed Supabase Storage
 * URL for CivicPulse buckets. Prevents SSRF, protocol downgrade, credentialed URLs,
 * and arbitrary third-party host fetching. Never echoes the URL or query token.
 */
export function isAllowedSignedSupabaseImageUrl(
  rawUrl: string,
  allowedOrigin: string | null = supabaseProjectOrigin
): boolean {
  if (!rawUrl || !allowedOrigin) return false;
  try {
    const parsed = new URL(rawUrl);
    const expected = new URL(allowedOrigin);
    if (parsed.protocol !== 'https:' || expected.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.origin !== expected.origin) return false;
    if (!ALLOWED_SIGNED_STORAGE_PATH.test(parsed.pathname)) return false;
    // Reject obvious private/loopback hostnames even if misconfigured
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    // Supabase signed Storage URLs must include a non-empty token parameter
    const token = parsed.searchParams.get('token');
    if (!token || token.trim().length < 10) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Converts a validated `data:image/...` URI or an authorized signed HTTPS
 * Supabase Storage URL into base64 + MIME for the `ai-verify` Edge Function.
 * Never logs or exposes signed URLs, tokens, or credentials in error messages.
 */
export async function resolveVerifyImageInput(
  rawUrl: string,
  opts: { allowedOrigin?: string | null; fetchImpl?: typeof fetch } = {}
): Promise<EncodedVerifyImage> {
  const value = (rawUrl || '').trim();
  if (!value) {
    throw new Error('Missing image source for AI verification.');
  }

  // Case 1: Inline data URI
  if (value.startsWith('data:')) {
    const match = value.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s);
    if (!match) {
      throw new Error('Only JPG, PNG, and WebP base64 data URIs are supported.');
    }
    const mimeType = match[1];
    const base64 = match[2].replace(/\s+/g, '');
    if (!ALLOWED_VERIFY_MIME.has(mimeType) || !base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new Error('Invalid base64 image payload.');
    }
    const byteLength = estimateBase64Bytes(base64);
    if (byteLength === 0 || byteLength > MAX_VERIFY_IMAGE_BYTES) {
      throw new Error('Image exceeds the 5 MB verification limit.');
    }
    return { base64, mimeType };
  }

  // Case 2: Authorized signed HTTPS Supabase Storage URL
  if (value.startsWith('https://')) {
    const allowedOrigin = opts.allowedOrigin !== undefined ? opts.allowedOrigin : supabaseProjectOrigin;
    if (!isAllowedSignedSupabaseImageUrl(value, allowedOrigin)) {
      throw new Error('Image URL is not an authorized signed Supabase Storage URL.');
    }
    const doFetch = opts.fetchImpl ?? fetch;
    let res: Response;
    try {
      res = await doFetch(value, {
        method: 'GET',
        credentials: 'omit',
        redirect: 'error',
      });
    } catch {
      throw new Error('Unable to retrieve signed storage image.');
    }
    if (!res.ok) {
      if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
        throw new Error('Signed image URL is expired or inaccessible.');
      }
      throw new Error(`Signed image retrieval failed (HTTP ${res.status}).`);
    }
    const rawContentType = res.headers.get('content-type') || '';
    const mimeType = rawContentType.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_VERIFY_MIME.has(mimeType)) {
      throw new Error('Retrieved image must be JPG, PNG, or WebP.');
    }
    const contentLengthHeader = res.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > MAX_VERIFY_IMAGE_BYTES) {
        throw new Error('Image exceeds the 5 MB verification limit.');
      }
    }
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_VERIFY_IMAGE_BYTES) {
      throw new Error('Retrieved image is empty or exceeds the 5 MB verification limit.');
    }
    return {
      base64: bytesToBase64(new Uint8Array(buffer)),
      mimeType,
    };
  }

  throw new Error('Unsupported image source format for AI verification.');
}

/**
 * Compares before-repair and after-repair images honestly.
 * Honestly flags uncertainty for manual review.
 */
export async function verifyResolutionImages(params: {
  beforeUrl: string;
  afterUrl: string;
  category: IssueCategory;
  description: string;
  workerNotes: string;
  language?: SupportedLanguage;
}): Promise<ResolutionVerificationResult> {
  const { beforeUrl, afterUrl, category, description, workerNotes, language = 'en' } = params;

  if (isEdgeAiEnabled && supabase) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const [beforeImg, afterImg] = await Promise.all([
        resolveVerifyImageInput(beforeUrl),
        resolveVerifyImageInput(afterUrl),
      ]);
      const invokePromise = supabase.functions.invoke('ai-verify', {
        body: {
          beforeBase64: beforeImg.base64,
          afterBase64: afterImg.base64,
          mimeType: beforeImg.mimeType,
          beforeMimeType: beforeImg.mimeType,
          afterMimeType: afterImg.mimeType,
          category,
          description,
          language,
        },
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'AbortError' })), 60_000);
      });
      const { data, error } = await Promise.race([invokePromise, timeoutPromise]);
      if (
        !error &&
        data &&
        !data.fallbackRequired &&
        typeof data.assessmentStatus === 'string' &&
        ALLOWED_ASSESSMENT_STATUSES.has(data.assessmentStatus) &&
        typeof data.summary === 'string' &&
        Array.isArray(data.checks)
      ) {
        return {
          assessmentStatus: data.assessmentStatus,
          confidence: Number.isFinite(Number(data.confidence))
            ? Math.min(1, Math.max(0, Number(data.confidence)))
            : 0.72,
          summary: data.summary,
          checks: data.checks,
          provider: 'gemini_edge',
          caveat: 'Automated comparison assists review only; final approval requires an authorized municipal officer.',
        };
      }
      const reason = error ? sanitizeFallbackReasonFromError(error) : data?.fallbackRequired ? 'upstream_unavailable' : 'invalid_response';
      console.warn(`[CivicPulse AI] ai-verify fell back to local comparison (reason=${reason}).`);
    } catch (err) {
      const reason = sanitizeFallbackReasonFromError(err);
      console.warn(`[CivicPulse AI] ai-verify exception; fell back to local comparison (reason=${reason}).`);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Exact same URL check (prevents lazy resubmission of the before image!)
  if (beforeUrl === afterUrl) {
    return {
      assessmentStatus: 'issue_persists',
      confidence: 0.94,
      summary: 'The submitted after-repair image is identical to the original complaint photograph.',
      checks: [
        { label: 'Distinct after-repair photo', passed: false, detail: 'Uploaded photo matches the original complaint photo exactly.' },
        { label: 'Visible surface improvement', passed: false, detail: 'No change detected between before and after images.' },
        { label: 'Location / context alignment', passed: true, detail: 'Same image frame.' },
        { label: 'Sufficient evidence clarity', passed: false, detail: 'Worker must upload a fresh post-repair photograph.' },
      ],
      provider: 'local_fallback',
      caveat: 'Flagged automatically by local pixel-similarity fallback engine. Manual review required.',
    };
  }

  const [fpA, fpB] = await Promise.all([getImageFingerprint(beforeUrl), getImageFingerprint(afterUrl)]);

  if (!fpA || !fpB) {
    return {
      assessmentStatus: 'uncertain_manual_review',
      confidence: 0.45,
      summary: 'Unable to run automated pixel comparison on these images; please verify manually.',
      checks: [
        { label: 'Distinct after-repair photo', passed: true, detail: 'Different image source detected.' },
        { label: 'Visible surface improvement', passed: 'uncertain', detail: 'Automated inspection unavailable — review side-by-side.' },
        { label: 'Location / context alignment', passed: 'uncertain', detail: 'Confirm landmarks match original complaint.' },
        { label: 'Worker completion notes', passed: workerNotes.trim().length >= 12 ? true : 'uncertain', detail: workerNotes.trim() || 'No detailed notes added.' },
      ],
      provider: 'local_fallback',
      caveat: 'Local fallback engine cannot prove a repair conclusively. Human review is required.',
    };
  }

  // Histogram intersection (color context similarity: 0..1)
  let histOverlap = 0;
  for (let i = 0; i < fpA.hist.length; i++) {
    histOverlap += Math.min(fpA.hist[i], fpB.hist[i]);
  }
  const colorSimilarity = Number((histOverlap / 3).toFixed(2));
  const brightnessDelta = Number(Math.abs(fpA.avgLum - fpB.avgLum).toFixed(1));
  const structuralChange = Number(Math.abs(fpA.edges - fpB.edges).toFixed(1));

  // Heuristics (honestly conservative)
  let assessmentStatus: ResolutionVerificationResult['assessmentStatus'] = 'uncertain_manual_review';
  let confidence = 0.61;
  let summary = 'Visual difference detected between photographs, but automated checks recommend careful manual verification.';

  if (colorSimilarity > 0.93 && structuralChange < 2.2) {
    assessmentStatus = 'issue_persists';
    confidence = 0.72;
    summary = 'The after-repair photograph appears very similar to the original defect image with minimal structural change.';
  } else if (colorSimilarity < 0.32) {
    assessmentStatus = 'unrelated_image';
    confidence = 0.64;
    summary = 'Color/lighting profiles differ sharply — the after photo may depict a different location or angle. Verify landmarks manually.';
  } else if (colorSimilarity >= 0.45 && structuralChange >= 2.0 && workerNotes.trim().length >= 10) {
    assessmentStatus = 'likely_improved';
    confidence = 0.74;
    summary = 'After-repair image shares surrounding context with visible texture/surface change. Recommended for authority confirmation.';
  }

  return {
    assessmentStatus,
    confidence,
    summary,
    checks: [
      {
        label: 'Same location / ambient context',
        passed: colorSimilarity >= 0.42 ? true : 'uncertain',
        detail: `Ambient palette overlap: ${Math.round(colorSimilarity * 100)}% (heuristic cue).`,
      },
      {
        label: 'Visible surface / texture change',
        passed: structuralChange >= 2.0 ? true : false,
        detail: `Edge-texture delta: ${structuralChange} (higher indicates repair/clearance change).`,
      },
      {
        label: 'Distinctness from original defect',
        passed: !(colorSimilarity > 0.95 && structuralChange < 1.5),
        detail: colorSimilarity > 0.95 ? 'Very close match to before photo — check closely.' : 'After photo clearly differs from initial report.',
      },
      {
        label: 'Worker field notes present',
        passed: workerNotes.trim().length >= 10,
        detail: workerNotes.trim().length >= 10 ? 'Completion notes recorded.' : 'Add brief repair notes for better auditability.',
      },
    ],
    provider: 'local_fallback',
    caveat: 'Advisory check by Local Canvas Heuristic Engine (no Gemini key in browser). Image comparison does NOT prove repair quality conclusively — human review is mandatory.',
    metrics: { colorSimilarity, brightnessDelta, structuralChange },
  };
}

/**
 * Predictive Civic Intelligence — transparent statistical hotspot clustering
 */
export function computePredictiveHotspots(complaints: Complaint[]): HotspotCluster[] {
  const valid = complaints.filter((c) => c.status !== 'withdrawn' && c.status !== 'rejected');
  if (valid.length === 0) return [];

  // Track flagged duplicate counts separately so duplicates never inflate genuine recurrence patterns
  const duplicateCounts = new Map<string, number>();
  const groups = new Map<string, Complaint[]>();
  for (const c of valid) {
    const key = `${c.locality}::${c.category}`;
    if (c.is_duplicate_flagged) {
      duplicateCounts.set(key, (duplicateCounts.get(key) || 0) + 1);
      continue;
    }
    const list = groups.get(key) || [];
    list.push(c);
    groups.set(key, list);
  }

  const now = Date.now();
  const clusters: HotspotCluster[] = [];

  groups.forEach((items, key) => {
    const [locality, category] = key.split('::') as [string, IssueCategory];
    const unresolved = items.filter((i) => i.status !== 'resolved').length;
    const resolvedCount = items.length - unresolved;
    const excludedDuplicateCount = duplicateCounts.get(key) || 0;
    const avgSev =
      items.reduce((sum, i) => sum + SEVERITY_META[i.severity].weight, 0) / items.length;
    const centerLat = items.reduce((s, i) => s + i.latitude, 0) / items.length;
    const centerLng = items.reduce((s, i) => s + i.longitude, 0) / items.length;

    const sortedDates = items
      .map((i) => new Date(i.created_at).getTime())
      .filter((t) => Number.isFinite(t))
      .sort((a, b) => a - b);
    const firstReportedAt = sortedDates.length ? new Date(sortedDates[0]).toISOString() : undefined;
    const latestReportedAt = sortedDates.length
      ? new Date(sortedDates[sortedDates.length - 1]).toISOString()
      : undefined;

    const recent14d = items.filter((i) => now - new Date(i.created_at).getTime() <= 14 * 86400000).length;
    const older = items.length - recent14d;
    const trend: HotspotCluster['trend'] =
      recent14d > older ? 'rising' : recent14d === older ? 'stable' : 'declining';

    const riskScore = items.length * 20 + unresolved * 15 + avgSev * 0.6;
    const recurrenceRisk: HotspotCluster['recurrenceRisk'] =
      riskScore >= 75 || items.length >= 3 ? 'high' : riskScore >= 45 || items.length >= 2 ? 'moderate' : 'low';

    const recs: Record<IssueCategory, string> = {
      pothole: 'Schedule full resurfacing inspection rather than repeat cold-patching.',
      garbage: 'Increase collection frequency and deploy a secondary sensor/enclosed bin.',
      drainage: 'Conduct pre-monsoon desilting and verify manhole cover latching.',
      water_leakage: 'Pressure-test the distribution sub-main to locate aging joints.',
      streetlight: 'Audit feeder timer/relay cabinet and replace worn underground cabling.',
      infrastructure: 'Perform quarterly structural safety walk-throughs.',
      other: 'Schedule periodic ward officer check-ins.',
    };

    const locMeta = HYDERABAD_LOCALITIES.find((l) => l.name === locality);
    const hasDemo = items.some((i) => i.is_demo);

    clusters.push({
      id: key,
      locality,
      centerLat,
      centerLng,
      category,
      complaintCount: items.length,
      unresolvedCount: unresolved,
      resolvedCount,
      excludedDuplicateCount,
      firstReportedAt,
      latestReportedAt,
      relatedComplaintIds: items.map((i) => i.id),
      avgSeverityScore: Math.round(avgSev),
      recurrenceRisk,
      trend,
      recommendation: `${recs[category]}${locMeta ? ` Prioritize stretch ${locMeta.sensitiveLandmark.toLowerCase()}.` : ''}`,
      basisNote: `Derived from ${items.length} ${hasDemo ? 'demo ' : ''}distinct report${items.length === 1 ? '' : 's'} (${recent14d} in last 14 days${excludedDuplicateCount > 0 ? `, ${excludedDuplicateCount} flagged duplicate${excludedDuplicateCount === 1 ? '' : 's'} excluded` : ''}). Rule-based historical pattern summary — not a predictive ML forecast.`,
    });
  });

  return clusters
    .sort((a, b) => {
      const rank = { high: 3, moderate: 2, low: 1 };
      return rank[b.recurrenceRisk] - rank[a.recurrenceRisk] || b.complaintCount - a.complaintCount;
    })
    .slice(0, 8);
}
