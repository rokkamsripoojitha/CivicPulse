import { describe, it, expect } from 'vitest';
import {
  analyzeImageAndReport,
  calculatePriority,
  computePredictiveHotspots,
  detectDuplicates,
  translateDescriptionToEnglish,
  verifyResolutionImages,
} from '@/services/aiEngine';
import { createSeedDatabase } from '@/services/seedData';
import { haversineDistanceMeters, maskAddressForPublic, textSimilarity } from '@/lib/utils';

describe('CivicPulse AI & Utility Engine', () => {
  it('calculates Haversine distance accurately for Hyderabad coordinates', () => {
    const gachibowli = { lat: 17.4401, lng: 78.3489 };
    const madhapur = { lat: 17.4483, lng: 78.3915 };
    const dist = haversineDistanceMeters(gachibowli.lat, gachibowli.lng, madhapur.lat, madhapur.lng);
    expect(dist).toBeGreaterThan(4000);
    expect(dist).toBeLessThan(5500);
  });

  it('masks house/plot numbers for public privacy listings', () => {
    const masked = maskAddressForPublic('H.No 12-4-88, Main Road, Gachibowli', 'Gachibowli');
    expect(masked).not.toContain('12-4-88');
    expect(masked).toContain('Main Road');
  });

  it('computes higher text similarity for matching civic descriptions', () => {
    const high = textSimilarity(
      'Deep pothole near Continental Hospital causing bike accident',
      'Large pothole near Continental Hospital junction'
    );
    const low = textSimilarity(
      'Broken streetlight pole on dark avenue',
      'Overflowing garbage dustbin near market'
    );
    expect(high).toBeGreaterThan(low);
  });

  it('classifies English, Hindi, and Telugu civic complaints via fallback AI', async () => {
    const en = await analyzeImageAndReport({
      description: 'Huge deep pothole on road near hospital emergency gate',
      language: 'en',
      locality: 'Gachibowli',
    });
    expect(en.suggestedCategory).toBe('pothole');
    expect(en.estimatedSeverity).toBe('critical');
    expect(en.provider).toBe('local_fallback');

    const hi = await analyzeImageAndReport({
      description: 'सड़क पर बहुत कचरा और गंदगी फैली हुई है',
      language: 'hi',
    });
    expect(hi.suggestedCategory).toBe('garbage');
    expect(hi.translatedEnglish).toBeTruthy();

    const te = await analyzeImageAndReport({
      description: 'మా వీధిలో వీధి దీపం వెలగడం లేదు చీకటిగా ఉంది',
      language: 'te',
    });
    expect(te.suggestedCategory).toBe('streetlight');
    expect(translateDescriptionToEnglish('రోడ్డులో గుంత ఉంది', 'te')).toContain('Telugu');
  });

  it('calculates explainable priority score higher for critical near-hospital issues', () => {
    const critical = calculatePriority({
      severity: 'critical',
      category: 'drainage',
      latitude: 17.4195, // Very close to Continental Hospital
      longitude: 78.3425,
      confirmationCount: 8,
      createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
      recurrenceCount: 3,
      affectedEstimate: 200,
    });
    const low = calculatePriority({
      severity: 'low',
      category: 'other',
      latitude: 17.30,
      longitude: 78.60,
      confirmationCount: 0,
      createdAt: new Date().toISOString(),
      recurrenceCount: 0,
      affectedEstimate: 5,
    });
    expect(critical.score).toBeGreaterThan(80);
    expect(critical.level).toBe('critical');
    expect(critical.factors).toHaveLength(6);
    expect(low.score).toBeLessThan(critical.score);
  });

  it('detects duplicate complaints near an existing open Hyderabad issue', async () => {
    const db = await createSeedDatabase();
    const matches = detectDuplicates({
      category: 'garbage',
      title: 'Overflowing dustbin beside KPHB Metro gate',
      description: 'Garbage bin overflowing with plastic waste near metro entrance',
      latitude: 17.4857,
      longitude: 78.4142,
      existingComplaints: db.complaints,
    });
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].complaintNumber).toBe('CP-2026-102');
    expect(matches[0].distanceMeters).toBeLessThan(100);
  });

  it('flags identical before/after resolution images automatically', async () => {
    const check = await verifyResolutionImages({
      beforeUrl: '/images/pothole.jpg',
      afterUrl: '/images/pothole.jpg',
      category: 'pothole',
      description: 'Large pothole',
      workerNotes: 'Done',
    });
    expect(check.assessmentStatus).toBe('issue_persists');
    expect(check.checks[0].passed).toBe(false);
  });

  it('clusters recurring hotspots from Hyderabad seed data', async () => {
    const db = await createSeedDatabase();
    const hotspots = computePredictiveHotspots(db.complaints);
    expect(hotspots.length).toBeGreaterThan(0);
    expect(hotspots[0].recommendation).toBeTruthy();
    expect(hotspots[0].basisNote).toContain('demo');
  });
});
