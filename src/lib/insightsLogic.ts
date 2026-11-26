import type { AiInsightContent, PlantRecommendation, ScoutRecord } from './types';

export interface FieldMetrics {
  total: number;
  healthy: number;
  diseased: number;
  caution: number;
  notTarget: number;
  healthyRatePct: number;
  avgConfidencePct: number;
  diseaseFrequencies: Array<{ disease: string; count: number }>;
  runTrends: Array<{
    runId: string;
    total: number;
    healthy: number;
    flagged: number;
    healthyPct: number;
  }>;
  confidenceBuckets: Array<{ label: string; count: number }>;
}

export function computeFieldMetrics(records: ScoutRecord[]): FieldMetrics {
  const total = records.length;
  let healthy = 0;
  let diseased = 0;
  let caution = 0;
  let notTarget = 0;
  let confSum = 0;
  let confCount = 0;

  const diseaseCounts = new Map<string, number>();
  const runMap = new Map<string, { total: number; healthy: number; flagged: number }>();
  const buckets = [
    { label: '90–100%', min: 0.9, max: 1.01, count: 0 },
    { label: '75–89%', min: 0.75, max: 0.9, count: 0 },
    { label: '50–74%', min: 0.5, max: 0.75, count: 0 },
    { label: '< 50%', min: 0, max: 0.5, count: 0 },
  ];

  for (const r of records) {
    if (r.status === 'healthy') healthy += 1;
    else if (r.status === 'diseased') diseased += 1;
    else if (r.status === 'caution') caution += 1;
    else notTarget += 1;

    if (r.confidence != null && Number.isFinite(r.confidence)) {
      confSum += r.confidence;
      confCount += 1;
      for (const b of buckets) {
        if (r.confidence >= b.min && r.confidence < b.max) {
          b.count += 1;
          break;
        }
      }
    }

    if ((r.status === 'diseased' || r.status === 'caution') && r.disease_guess) {
      const key = r.disease_guess.trim();
      if (key) {
        diseaseCounts.set(key, (diseaseCounts.get(key) ?? 0) + 1);
      }
    }

    const runKey = r.scout_run_id ? r.scout_run_id.slice(0, 8) : 'Direct';
    const cur = runMap.get(runKey) ?? { total: 0, healthy: 0, flagged: 0 };
    cur.total += 1;
    if (r.status === 'healthy') cur.healthy += 1;
    if (r.status === 'diseased' || r.status === 'caution') cur.flagged += 1;
    runMap.set(runKey, cur);
  }

  const cropTotal = healthy + diseased + caution;
  const healthyRatePct = cropTotal > 0 ? Math.round((healthy / cropTotal) * 100) : 0;
  const avgConfidencePct = confCount > 0 ? Math.round((confSum / confCount) * 100) : 0;

  const diseaseFrequencies = [...diseaseCounts.entries()]
    .map(([disease, count]) => ({ disease, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const runTrends = [...runMap.entries()].map(([runId, stats]) => ({
    runId,
    total: stats.total,
    healthy: stats.healthy,
    flagged: stats.flagged,
    healthyPct: stats.total > 0 ? Math.round((stats.healthy / stats.total) * 100) : 0,
  }));

  return {
    total,
    healthy,
    diseased,
    caution,
    notTarget,
    healthyRatePct,
    avgConfidencePct,
    diseaseFrequencies,
    runTrends,
    confidenceBuckets: buckets.map(({ label, count }) => ({ label, count })),
  };
}

export function deterministicHash(input: string): string {
  // Pure FNV-1a 64-bit split hex digest so it works in any runtime without Node crypto dependency
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function parseAiInsightJson(raw: string): AiInsightContent | null {
  try {
    const cleaned = raw
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '');
    const parsed = JSON.parse(cleaned) as Partial<AiInsightContent>;
    if (!parsed || typeof parsed.summary !== 'string' || !parsed.summary.trim()) {
      return null;
    }
    const riskLevel =
      parsed.risk_level === 'low' ||
      parsed.risk_level === 'moderate' ||
      parsed.risk_level === 'high'
        ? parsed.risk_level
        : 'moderate';

    const findings = Array.isArray(parsed.findings)
      ? parsed.findings.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const actions = Array.isArray(parsed.actions)
      ? parsed.actions
          .filter((a) => a && typeof a.action === 'string' && a.action.trim().length > 0)
          .map((a) => ({
            priority:
              a.priority === 'urgent' || a.priority === 'this_week' || a.priority === 'monitor'
                ? a.priority
                : ('this_week' as const),
            action: a.action.trim(),
            why: typeof a.why === 'string' ? a.why.trim() : '',
            timing: typeof a.timing === 'string' ? a.timing.trim() : 'This week',
          }))
      : [];
    const monitoring = Array.isArray(parsed.monitoring)
      ? parsed.monitoring.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const limitations = Array.isArray(parsed.limitations)
      ? parsed.limitations.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];

    return {
      summary: parsed.summary.trim(),
      risk_level: riskLevel,
      findings,
      actions,
      monitoring,
      limitations,
    };
  } catch {
    return null;
  }
}

export function parsePlantRecommendationJson(raw: string): PlantRecommendation | null {
  try {
    const cleaned = raw
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '');
    const parsed = JSON.parse(cleaned) as Partial<PlantRecommendation>;
    if (!parsed || typeof parsed.summary !== 'string' || !parsed.summary.trim()) {
      return null;
    }
    const urgency =
      parsed.urgency === 'urgent' ||
      parsed.urgency === 'this_week' ||
      parsed.urgency === 'monitor'
        ? parsed.urgency
        : 'this_week';
    const steps = Array.isArray(parsed.steps)
      ? parsed.steps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];
    return {
      summary: parsed.summary.trim(),
      urgency,
      steps,
      monitoring:
        typeof parsed.monitoring === 'string' && parsed.monitoring.trim()
          ? parsed.monitoring.trim()
          : 'Re-inspect affected leaves in 48–72 hours and confirm with a local agricultural extension officer.',
      disclaimer:
        'AI-generated guidance from camera images. Verify with an agronomist before acting.',
      generated_at: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export const AI_DISCLAIMER =
  'AI-generated guidance from camera images. Verify with an agronomist before acting.';

export function buildFallbackPlantRecommendation(record: ScoutRecord): PlantRecommendation {
  if (record.status === 'not_target') {
    return {
      summary:
        'The camera did not detect a tomato plant in this frame, so no crop health diagnosis is recommended.',
      urgency: 'monitor',
      steps: [
        'Reposition the tomato foliage clearly within the camera frame and run Check my crop health again.',
        'Ensure bright, even daylight without shadows blocking the leaves or fruit.',
      ],
      monitoring: 'Retake the capture before making any field decision.',
      disclaimer: AI_DISCLAIMER,
      generated_at: new Date().toISOString(),
    };
  }

  if (record.status === 'healthy') {
    return {
      summary:
        'This tomato plant looks healthy with no visible disease symptoms in the captured frame.',
      urgency: 'monitor',
      steps: [
        'Keep watering consistently at the base of the plant rather than wetting leaves.',
        'Maintain good spacing and pruning of lower suckers for airflow.',
        'Continue routine weekly scouting with Kdroid.',
      ],
      monitoring: 'Re-check on the next scheduled scout run.',
      disclaimer: AI_DISCLAIMER,
      generated_at: new Date().toISOString(),
    };
  }

  const guess = record.disease_guess ? `${record.disease_guess} (visual estimate)` : 'possible foliar stress';
  const confText =
    record.confidence != null ? `${Math.round(record.confidence * 100)}% model confidence` : 'moderate visual uncertainty';

  return {
    summary: `Camera screening flagged ${guess} with ${confText}. Isolate and verify the plant in person before acting.`,
    urgency: record.status === 'diseased' ? 'urgent' : 'this_week',
    steps: [
      'Inspect the underside of leaves and stem closely in daylight; prune heavily spotted lower leaves using clean shears.',
      'Remove fallen plant debris from the mulch around this spot and avoid working wet plants to prevent spread.',
      'Switch to base/drip watering in the morning so foliage dries quickly and improve airflow between neighbouring plants.',
      'Confirm the visual diagnosis with your local agricultural extension officer before applying any crop protection input.',
    ],
    monitoring:
      'Re-scout this plant and its two closest neighbours in 48 hours to track whether spots are spreading.',
    disclaimer: AI_DISCLAIMER,
    generated_at: new Date().toISOString(),
  };
}

export function buildCsvReport(records: ScoutRecord[]): string {
  const escape = (val: unknown): string => {
    const s = val == null ? '' : String(val);
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const headers = [
    'capture_id',
    'captured_at',
    'status',
    'disease_guess',
    'ripeness',
    'confidence',
    'row_number',
    'plant_index',
    'scout_run_id',
    'seq',
    'distance_m',
    'note',
  ];

  const lines = [headers.join(',')];
  for (const r of records) {
    lines.push(
      [
        r.capture_id,
        r.captured_at,
        r.status,
        r.disease_guess ?? '',
        r.ripeness ?? '',
        r.confidence != null ? r.confidence.toFixed(2) : '',
        r.row_number ?? '',
        r.plant_index ?? '',
        r.scout_run_id ?? '',
        r.seq ?? '',
        r.distance_m ?? '',
        r.note ?? '',
      ]
        .map(escape)
        .join(','),
    );
  }
  return lines.join('\n');
}

export function buildSimplePdfBuffer(params: {
  farmName: string;
  robotName: string;
  dateRangeLabel: string;
  metrics: FieldMetrics;
  flaggedRecords: ScoutRecord[];
  aiSummary?: AiInsightContent | null;
}): Uint8Array {
  // Minimal valid single/multi-page PDF using built-in Helvetica font (no external deps)
  const sanitizePdfText = (txt: string) =>
    txt
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const lines: string[] = [
    'KDROID AUTONOMOUS CROP SCOUTING REPORT',
    `Farm: ${params.farmName}  |  Robot: ${params.robotName}`,
    `Period: ${params.dateRangeLabel}`,
    '------------------------------------------------------------------------',
    `Plants Scouted: ${params.metrics.total}   Healthy: ${params.metrics.healthy} (${params.metrics.healthyRatePct}%)   Diseased: ${params.metrics.diseased}   Caution: ${params.metrics.caution}`,
    `Average Confidence: ${params.metrics.avgConfidencePct}%`,
    '',
    'DISEASE FREQUENCY:',
    ...(params.metrics.diseaseFrequencies.length > 0
      ? params.metrics.diseaseFrequencies.map((d) => `  - ${d.disease}: ${d.count} captures`)
      : ['  - No diseased captures recorded in this range.']),
    '',
    'TOP FLAGGED PLANTS:',
    ...(params.flaggedRecords.length > 0
      ? params.flaggedRecords.slice(0, 10).map((r) => {
          const conf = r.confidence != null ? `${Math.round(r.confidence * 100)}%` : 'n/a';
          const loc =
            r.row_number != null && r.plant_index != null
              ? `Row ${r.row_number} Plant ${r.plant_index}`
              : r.scout_run_id
                ? `Run ${r.scout_run_id.slice(0, 6)} #${r.seq ?? '-'}`
                : r.capture_id;
          return `  - [${r.status.toUpperCase()}] ${loc} | ${r.disease_guess ?? 'Flagged'} (${conf})`;
        })
      : ['  - None']),
    '',
  ];

  if (params.aiSummary) {
    lines.push('AI AGRONOMIC SUMMARY:');
    lines.push(`  Risk level: ${params.aiSummary.risk_level.toUpperCase()}`);
    lines.push(`  ${params.aiSummary.summary}`);
    for (const a of params.aiSummary.actions.slice(0, 5)) {
      lines.push(`  * [${a.priority.toUpperCase()}] ${a.action} (${a.timing})`);
    }
    lines.push('');
  }

  lines.push(AI_DISCLAIMER);
  lines.push('Generated by Kdroid');

  const wrappedLines: string[] = [];
  for (const line of lines) {
    if (line.length <= 88) {
      wrappedLines.push(line);
    } else {
      const words = line.split(' ');
      let cur = '';
      for (const w of words) {
        if ((cur + ' ' + w).trim().length > 88) {
          wrappedLines.push(cur.trim());
          cur = w;
        } else {
          cur = `${cur} ${w}`.trim();
        }
      }
      if (cur) wrappedLines.push(cur);
    }
  }

  const streamOps = ['BT', '/F1 10 Tf', '50 760 Td', '14 TL'];
  wrappedLines.slice(0, 48).forEach((line, idx) => {
    const safe = sanitizePdfText(line);
    if (idx === 0) {
      streamOps.push(`/F1 13 Tf (${safe}) Tj /F1 10 Tf`);
    } else {
      streamOps.push(`T* (${safe}) Tj`);
    }
  });
  streamOps.push('ET');
  const stream = streamOps.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}
