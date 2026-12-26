import type {
  ComplaintStatus,
  IssueCategory,
  IssueSeverity,
  SupportedLanguage,
  UserRole,
} from '@/types/database';

export const APP_CONFIG = {
  name: import.meta.env.VITE_APP_NAME || 'CivicPulse',
  tagline: 'Smarter Cities. Faster Solutions.',
  defaultCity: import.meta.env.VITE_DEFAULT_CITY || 'Hyderabad',
  defaultLat: Number(import.meta.env.VITE_DEFAULT_LAT || 17.4401),
  defaultLng: Number(import.meta.env.VITE_DEFAULT_LNG || 78.3489),
};

export interface CategoryMeta {
  id: IssueCategory;
  label: string;
  shortLabel: string;
  labelHi: string;
  labelTe: string;
  color: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  departmentCode: string;
  description: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'pothole',
    label: 'Potholes & Road Damage',
    shortLabel: 'Potholes',
    labelHi: 'गड्ढे और सड़क क्षति',
    labelTe: 'గుంతలు మరియు రోడ్డు నష్టం',
    color: '#4F46E5',
    bgClass: 'bg-indigo-50 dark:bg-indigo-950/50',
    textClass: 'text-indigo-700 dark:text-indigo-300',
    borderClass: 'border-indigo-200 dark:border-indigo-800',
    departmentCode: 'RDI',
    description: 'Road craters, cracked asphalt, damaged speed breakers, uneven patches.',
  },
  {
    id: 'garbage',
    label: 'Garbage & Sanitation',
    shortLabel: 'Garbage',
    labelHi: 'कचरा और स्वच्छता',
    labelTe: 'చెత్త మరియు పారిశుధ్యం',
    color: '#10B981',
    bgClass: 'bg-emerald-50 dark:bg-emerald-950/50',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    borderClass: 'border-emerald-200 dark:border-emerald-800',
    departmentCode: 'SAN',
    description: 'Overflowing dustbins, uncollected waste, illegal dumping, dirty streets.',
  },
  {
    id: 'streetlight',
    label: 'Streetlights',
    shortLabel: 'Streetlights',
    labelHi: 'स्ट्रीटलाइट',
    labelTe: 'వీధి దీపాలు',
    color: '#8B5CF6',
    bgClass: 'bg-violet-50 dark:bg-violet-950/50',
    textClass: 'text-violet-700 dark:text-violet-300',
    borderClass: 'border-violet-200 dark:border-violet-800',
    departmentCode: 'ELC',
    description: 'Non-working streetlamps, flickering LEDs, dark stretches, tilted poles.',
  },
  {
    id: 'water_leakage',
    label: 'Water Leakage',
    shortLabel: 'Water Leak',
    labelHi: 'पानी का रिसाव',
    labelTe: 'నీటి లీకేజీ',
    color: '#0EA5E9',
    bgClass: 'bg-sky-50 dark:bg-sky-950/50',
    textClass: 'text-sky-700 dark:text-sky-300',
    borderClass: 'border-sky-200 dark:border-sky-800',
    departmentCode: 'WTR',
    description: 'Burst pipelines, leaking valves, clean water wastage on streets.',
  },
  {
    id: 'drainage',
    label: 'Drainage',
    shortLabel: 'Drainage',
    labelHi: 'जल निकासी',
    labelTe: 'డ్రైనేజీ',
    color: '#F59E0B',
    bgClass: 'bg-amber-50 dark:bg-amber-950/50',
    textClass: 'text-amber-700 dark:text-amber-300',
    borderClass: 'border-amber-200 dark:border-amber-800',
    departmentCode: 'DRN',
    description: 'Blocked storm drains, overflowing sewage, open manhole covers.',
  },
  {
    id: 'infrastructure',
    label: 'Public Infrastructure',
    shortLabel: 'Infrastructure',
    labelHi: 'सार्वजनिक बुनियादी ढांचा',
    labelTe: 'ప్రజా మౌలిక సదుపాయాలు',
    color: '#0D9488',
    bgClass: 'bg-teal-50 dark:bg-teal-950/50',
    textClass: 'text-teal-700 dark:text-teal-300',
    borderClass: 'border-teal-200 dark:border-teal-800',
    departmentCode: 'RDI',
    description: 'Broken footpaths, damaged railings, bus shelter or park fixtures.',
  },
  {
    id: 'other',
    label: 'Other Civic Issues',
    shortLabel: 'Other',
    labelHi: 'अन्य नागरिक मुद्दे',
    labelTe: 'ఇతర పౌర సమస్యలు',
    color: '#64748B',
    bgClass: 'bg-slate-100 dark:bg-slate-800/70',
    textClass: 'text-slate-700 dark:text-slate-300',
    borderClass: 'border-slate-200 dark:border-slate-700',
    departmentCode: 'GEN',
    description: 'Any other local public safety, hygiene, or amenity concern.',
  },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<
  IssueCategory,
  CategoryMeta
>;

export function getCategoryLabel(cat: IssueCategory, lang: SupportedLanguage = 'en'): string {
  const m = CATEGORY_MAP[cat] || CATEGORY_MAP.other;
  if (lang === 'hi') return m.labelHi;
  if (lang === 'te') return m.labelTe;
  return m.label;
}

export const SEVERITY_META: Record<
  IssueSeverity,
  { label: string; color: string; bg: string; text: string; border: string; weight: number }
> = {
  low: {
    label: 'Low',
    color: '#D97706',
    bg: 'bg-amber-50 dark:bg-amber-950/50',
    text: 'text-amber-800 dark:text-amber-300',
    border: 'border-amber-200 dark:border-amber-800',
    weight: 10,
  },
  medium: {
    label: 'Medium',
    color: '#EA580C',
    bg: 'bg-orange-50 dark:bg-orange-950/50',
    text: 'text-orange-800 dark:text-orange-300',
    border: 'border-orange-200 dark:border-orange-800',
    weight: 20,
  },
  high: {
    label: 'High',
    color: '#DC2626',
    bg: 'bg-red-50 dark:bg-red-950/50',
    text: 'text-red-700 dark:text-red-300',
    border: 'border-red-200 dark:border-red-800',
    weight: 30,
  },
  critical: {
    label: 'Critical',
    color: '#991B1B',
    bg: 'bg-rose-100/90 dark:bg-rose-950/75',
    text: 'text-rose-900 dark:text-rose-200',
    border: 'border-rose-300 dark:border-rose-800',
    weight: 40,
  },
};

export const STATUS_META: Record<
  ComplaintStatus,
  { label: string; bg: string; text: string; border: string; dot: string; step: number }
> = {
  submitted: {
    label: 'Submitted',
    bg: 'bg-slate-100 dark:bg-slate-800',
    text: 'text-slate-700 dark:text-slate-300',
    border: 'border-slate-200 dark:border-slate-700',
    dot: 'bg-slate-500',
    step: 0,
  },
  ai_analyzed: {
    label: 'AI Analyzed',
    bg: 'bg-indigo-50 dark:bg-indigo-950/60',
    text: 'text-indigo-700 dark:text-indigo-300',
    border: 'border-indigo-200 dark:border-indigo-800',
    dot: 'bg-indigo-500',
    step: 1,
  },
  under_review: {
    label: 'Under Review',
    bg: 'bg-blue-50 dark:bg-blue-950/60',
    text: 'text-blue-700 dark:text-blue-300',
    border: 'border-blue-200 dark:border-blue-800',
    dot: 'bg-blue-500',
    step: 2,
  },
  assigned: {
    label: 'Assigned',
    bg: 'bg-violet-50 dark:bg-violet-950/60',
    text: 'text-violet-700 dark:text-violet-300',
    border: 'border-violet-200 dark:border-violet-800',
    dot: 'bg-violet-500',
    step: 3,
  },
  in_progress: {
    label: 'In Progress',
    bg: 'bg-amber-50 dark:bg-amber-950/60',
    text: 'text-amber-800 dark:text-amber-300',
    border: 'border-amber-200 dark:border-amber-800',
    dot: 'bg-amber-500',
    step: 4,
  },
  resolution_submitted: {
    label: 'Resolution Submitted',
    bg: 'bg-cyan-50 dark:bg-cyan-950/60',
    text: 'text-cyan-700 dark:text-cyan-300',
    border: 'border-cyan-200 dark:border-cyan-800',
    dot: 'bg-cyan-500',
    step: 5,
  },
  verified: {
    label: 'Verified',
    bg: 'bg-teal-50 dark:bg-teal-950/60',
    text: 'text-teal-700 dark:text-teal-300',
    border: 'border-teal-200 dark:border-teal-800',
    dot: 'bg-teal-500',
    step: 6,
  },
  resolved: {
    label: 'Resolved',
    bg: 'bg-emerald-50 dark:bg-emerald-950/60',
    text: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-200 dark:border-emerald-800',
    dot: 'bg-emerald-500',
    step: 7,
  },
  rejected: {
    label: 'Rejected',
    bg: 'bg-red-50 dark:bg-red-950/60',
    text: 'text-red-700 dark:text-red-300',
    border: 'border-red-200 dark:border-red-800',
    dot: 'bg-red-500',
    step: -1,
  },
  withdrawn: {
    label: 'Withdrawn',
    bg: 'bg-slate-100 dark:bg-slate-800/70',
    text: 'text-slate-500 dark:text-slate-400',
    border: 'border-slate-200 dark:border-slate-700',
    dot: 'bg-slate-400',
    step: -2,
  },
};

export const TIMELINE_STEPS: ComplaintStatus[] = [
  'submitted',
  'ai_analyzed',
  'under_review',
  'assigned',
  'in_progress',
  'resolution_submitted',
  'verified',
  'resolved',
];

export const HYDERABAD_LOCALITIES: {
  name: string;
  lat: number;
  lng: number;
  zone: string;
  sensitiveLandmark: string;
}[] = [
  { name: 'Kukatpally', lat: 17.4849, lng: 78.4138, zone: 'West Zone', sensitiveLandmark: 'Near KPHB Government School & Metro Station' },
  { name: 'Miyapur', lat: 17.4968, lng: 78.3614, zone: 'West Zone', sensitiveLandmark: 'Near Miyapur Terminal & Primary Health Center' },
  { name: 'Gachibowli', lat: 17.4401, lng: 78.3489, zone: 'IT Corridor', sensitiveLandmark: 'Near Continental Hospital & IIIT Junction' },
  { name: 'Madhapur', lat: 17.4483, lng: 78.3915, zone: 'IT Corridor', sensitiveLandmark: 'Near HITEC Metro & Medicover Clinic' },
  { name: 'Ameerpet', lat: 17.4375, lng: 78.4482, zone: 'Central Zone', sensitiveLandmark: 'Near Ameerpet Interchange & Coaching Hub' },
  { name: 'Secunderabad', lat: 17.4399, lng: 78.4983, zone: 'North Zone', sensitiveLandmark: 'Near Gandhi Hospital & Railway Junction' },
  { name: 'LB Nagar', lat: 17.3457, lng: 78.5522, zone: 'East Zone', sensitiveLandmark: 'Near LB Nagar Ring Road & Kamineni Hospital' },
  { name: 'Kondapur', lat: 17.4600, lng: 78.3568, zone: 'IT Corridor', sensitiveLandmark: 'Near Chirec Public School & KIMS Hospital' },
];

export const ROLE_HOME_ROUTE: Record<UserRole, string> = {
  citizen: '/citizen',
  admin: '/authority',
  department_manager: '/authority/departments',
  worker: '/worker',
};

export const ROLE_LABEL: Record<UserRole, string> = {
  citizen: 'Citizen',
  admin: 'Municipal Administrator',
  department_manager: 'Department Manager',
  worker: 'Field Worker',
};

/** Demo credentials strictly for local/demo evaluation */
export const DEMO_ACCOUNTS = [
  {
    role: 'citizen' as UserRole,
    label: 'Citizen',
    name: 'Ananya Reddy',
    email: 'citizen@civicpulse.demo',
    pass: 'Demo@1234',
    desc: 'Report issues, track complaints, confirm nearby issues',
  },
  {
    role: 'admin' as UserRole,
    label: 'Municipal Admin',
    name: 'Rajeshwar Rao',
    email: 'admin@civicpulse.demo',
    pass: 'Demo@1234',
    desc: 'Full authority overview, analytics, verification & assignments',
  },
  {
    role: 'department_manager' as UserRole,
    label: 'Dept. Manager',
    name: 'Priya Sharma',
    email: 'manager@civicpulse.demo',
    pass: 'Demo@1234',
    desc: 'Manage Roads & Infrastructure queue and assign workers',
  },
  {
    role: 'worker' as UserRole,
    label: 'Field Worker',
    name: 'Vikram Naik',
    email: 'worker@civicpulse.demo',
    pass: 'Demo@1234',
    desc: 'View assigned field tasks & upload repair proof photos',
  },
];

export const UI_TRANSLATIONS: Record<SupportedLanguage, Record<string, string>> = {
  en: {
    welcome: 'Welcome back',
    reportIssue: 'Report an Issue',
    dashboard: 'Dashboard',
    myComplaints: 'My Complaints',
    nearbyIssues: 'Nearby Issues',
    community: 'Community',
    notifications: 'Notifications',
    profile: 'Profile & Settings',
    totalSubmitted: 'Total Submitted',
    inProgress: 'In Progress',
    resolved: 'Resolved',
    recentComplaints: 'Recent Complaints',
    nearbyAlerts: 'Local Civic Alerts',
    howItWorks: 'How Resolution Works',
    confirmIssue: 'I also see this issue',
    confirmed: 'Confirmed',
    searchPlaceholder: 'Search complaints, localities, IDs...',
    signOut: 'Sign out',
    demoNotice: 'Demo Mode — Illustrative Hyderabad data stored locally in your browser',
  },
  hi: {
    welcome: 'वापस स्वागत है',
    reportIssue: 'समस्या रिपोर्ट करें',
    dashboard: 'डैशबोर्ड',
    myComplaints: 'मेरी शिकायतें',
    nearbyIssues: 'आसपास के मुद्दे',
    community: 'समुदाय',
    notifications: 'सूचनाएं',
    profile: 'प्रोफ़ाइल और सेटिंग्स',
    totalSubmitted: 'कुल दर्ज शिकायतें',
    inProgress: 'प्रगति पर',
    resolved: 'सुलझ गईं',
    recentComplaints: 'हाल की शिकायतें',
    nearbyAlerts: 'स्थानीय नागरिक अलर्ट',
    howItWorks: 'समाधान प्रक्रिया कैसे काम करती है',
    confirmIssue: 'मैं भी यह समस्या देख रहा हूँ',
    confirmed: 'पुष्टि की गई',
    searchPlaceholder: 'शिकायत, इलाका या आईडी खोजें...',
    signOut: 'लॉग आउट',
    demoNotice: 'डेमो मोड — आपके ब्राउज़र में स्थानीय रूप से संग्रहीत उदाहरणात्मक हैदराबाद डेटा',
  },
  te: {
    welcome: 'తిరిగి స్వాగతం',
    reportIssue: 'సమస్యను నివేదించండి',
    dashboard: 'డాష్‌బోర్డ్',
    myComplaints: 'నా ఫిర్యాదులు',
    nearbyIssues: 'సమీప సమస్యలు',
    community: 'కమ్యూనిటీ',
    notifications: 'నోటిఫికేషన్లు',
    profile: 'ప్రొఫైల్ & సెట్టింగ్స్',
    totalSubmitted: 'మొత్తం సమర్పించినవి',
    inProgress: 'పురోగతిలో',
    resolved: 'పరిష్కరించబడినవి',
    recentComplaints: 'ఇటీవలి ఫిర్యాదులు',
    nearbyAlerts: 'స్థానిక పౌర హెచ్చరికలు',
    howItWorks: 'పరిష్కార ప్రక్రియ ఎలా పనిచేస్తుంది',
    confirmIssue: 'నేను కూడా ఈ సమస్యను చూస్తున్నాను',
    confirmed: 'నిర్ధారించబడింది',
    searchPlaceholder: 'ఫిర్యాదులు, ప్రాంతాలు, ఐడీలను వెతకండి...',
    signOut: 'సైన్ అవుట్',
    demoNotice: 'డెమో మోడ్ — మీ బ్రౌజర్‌లో స్థానికంగా సేవ్ చేసిన హైదరాబాద్ నమూనా డేటా',
  },
};

export const LANGUAGE_LABELS: Record<SupportedLanguage, { name: string; native: string }> = {
  en: { name: 'English', native: 'English' },
  hi: { name: 'Hindi', native: 'हिन्दी' },
  te: { name: 'Telugu', native: 'తెలుగు' },
};
