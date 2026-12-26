import type { IssueCategory, IssueSeverity, PriorityFactor, SupportedLanguage } from './database';

export type AiFallbackReason =
  | 'edge_ai_disabled'
  | 'timeout'
  | 'upstream_unavailable'
  | 'auth_error'
  | 'http_error'
  | 'invalid_response'
  | 'network_error';

export interface ImageAnalysisResult {
  detectedIssue: string;
  suggestedCategory: IssueCategory;
  estimatedSeverity: IssueSeverity;
  confidence: number;
  explanation: string;
  recommendedAction: string;
  suggestedDepartmentCode: string;
  aiSummary: string;
  translatedEnglish?: string;
  provider: 'gemini_edge' | 'local_fallback';
  fallbackReason?: AiFallbackReason;
  fallbackSummary?: string;
  caveat: string;
  imageSignals?: {
    brightness: number;
    contrast: number;
    dominantTone: string;
    aspectRatio: string;
    width: number;
    height: number;
  };
}

export interface DuplicateMatch {
  complaintId: string;
  complaintNumber: string;
  title: string;
  category: IssueCategory;
  locality: string;
  distanceMeters: number;
  textSimilarity: number;
  matchScore: number;
  confirmationCount: number;
  status: string;
  imageUrl: string;
  createdAt: string;
  reason: string;
}

export interface PriorityResult {
  score: number;
  level: 'low' | 'medium' | 'high' | 'critical';
  reason: string;
  factors: PriorityFactor[];
  nearbySensitivePlace?: string;
}

export interface HotspotCluster {
  id: string;
  locality: string;
  centerLat: number;
  centerLng: number;
  category: IssueCategory;
  complaintCount: number;
  unresolvedCount: number;
  resolvedCount?: number;
  excludedDuplicateCount?: number;
  firstReportedAt?: string;
  latestReportedAt?: string;
  relatedComplaintIds?: string[];
  avgSeverityScore: number;
  recurrenceRisk: 'low' | 'moderate' | 'high';
  trend: 'rising' | 'stable' | 'declining';
  recommendation: string;
  basisNote: string;
}

export interface ResolutionVerificationResult {
  assessmentStatus: 'likely_improved' | 'uncertain_manual_review' | 'issue_persists' | 'unrelated_image';
  confidence: number;
  summary: string;
  checks: {
    label: string;
    passed: boolean | 'uncertain';
    detail: string;
  }[];
  provider: 'gemini_edge' | 'local_fallback';
  caveat: string;
  metrics?: {
    colorSimilarity: number;
    brightnessDelta: number;
    structuralChange: number;
  };
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  language?: SupportedLanguage;
  suggestions?: string[];
  disclaimer?: string;
}
