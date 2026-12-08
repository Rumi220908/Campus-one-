import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { assets, departments } from '../../db/schema.ts';
import { IssueCategory, IssueSeverity, TriageResult } from '../../shared/types.ts';
import { issueCategorySchema, issueSeveritySchema } from '../../shared/validators.ts';

const aiOutputSchema = z.object({
  category: issueCategorySchema,
  severity: issueSeveritySchema,
  departmentCode: z.enum(['FAC', 'ELEC', 'IT', 'HOSTEL', 'ACAD']),
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(3).max(240),
});

const CATEGORY_TO_DEPT: Record<IssueCategory, string> = {
  plumbing: 'FAC',
  electrical: 'ELEC',
  hvac: 'ELEC',
  it_av: 'IT',
  accessibility: 'FAC',
  structural: 'FAC',
  safety: 'FAC',
};

export function ruleBasedTriage(params: {
  description: string;
  assetCategory?: string | null;
  isAccessibilityCritical?: boolean;
}): Omit<TriageResult, 'departmentId' | 'departmentName'> {
  const text = params.description.toLowerCase();

  let category: IssueCategory = 'plumbing';
  if (
    params.isAccessibilityCritical ||
    /(ramp|lift|elevator|wheelchair|braille|tactile|step-free|handrail)/.test(text)
  ) {
    category = 'accessibility';
  } else if (/(leak|pipe|water|tap|cooler|drain|flush|sink|pump|seepage)/.test(text)) {
    category = 'plumbing';
  } else if (/(spark|wire|socket|power|breaker|short|outage|light|switch)/.test(text)) {
    category = 'electrical';
  } else if (/(ac|air|chiller|cooling|hvac|heat|thermostat|vent|fan)/.test(text)) {
    category = 'hvac';
  } else if (/(projector|wifi|network|hdmi|mic|speaker|screen|printer|computer)/.test(text)) {
    category = 'it_av';
  } else if (/(crack|door|hinge|window|tile|ceiling|lock|wall)/.test(text)) {
    category = 'structural';
  } else if (/(fire|smoke|hazard|slip|alarm|gas|emergency|glass)/.test(text)) {
    category = 'safety';
  } else if (
    params.assetCategory &&
    issueCategorySchema.safeParse(params.assetCategory).success
  ) {
    category = params.assetCategory as IssueCategory;
  }

  let severity: IssueSeverity = 'medium';
  if (
    /(fire|smoke|spark|shock|flood|stuck|trapped|urgent|critical|out of service|broken lift|hazard)/.test(
      text
    ) ||
    params.isAccessibilityCritical
  ) {
    severity = 'high';
  } else if (/(minor|cosmetic|squeak|dim|scuff|slow)/.test(text)) {
    severity = 'low';
  }
  if (/(fire|gas|trapped|electrocution|collapse|flooding)/.test(text)) {
    severity = 'critical';
  }

  let departmentCode = CATEGORY_TO_DEPT[category];
  if (/(hostel|dorm|wing|washroom|mess)/.test(text) && category === 'plumbing') {
    departmentCode = 'HOSTEL';
  }

  return {
    category,
    severity,
    departmentCode,
    source: 'rules',
    confidence: 0.84,
    rationale: `Rule-based routing matched "${category}" keywords and assigned ${departmentCode}.`,
  };
}

export async function runHybridTriage(params: {
  description: string;
  assetId?: string | null;
  photoBase64?: string;
  photoMimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
}): Promise<TriageResult> {
  const deptRows = await db.select().from(departments);
  const deptByCode = Object.fromEntries(deptRows.map((d) => [d.code, d]));

  let assetCategory: string | null = null;
  let isAccessibilityCritical = false;
  let assetContext = '';

  if (params.assetId) {
    const assetRows = await db
      .select()
      .from(assets)
      .where(eq(assets.id, params.assetId))
      .limit(1);
    const asset = assetRows[0];
    if (asset) {
      assetCategory = asset.category;
      isAccessibilityCritical = asset.isAccessibilityCritical;
      assetContext = `Asset: ${asset.name} (${asset.assetCode}), Category: ${asset.category}, Accessibility Critical: ${asset.isAccessibilityCritical}.`;
    }
  }

  const resolveDept = (code: string) => {
    const dept = deptByCode[code] || deptByCode['FAC'] || deptRows[0];
    return {
      departmentId: dept?.id ?? null,
      departmentName: dept?.name ?? 'Facilities & Plumbing',
      departmentCode: dept?.code ?? code,
    };
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const hasUsableKey =
    Boolean(apiKey) &&
    apiKey !== 'MY_GEMINI_API_KEY' &&
    process.env.NODE_ENV !== 'test' &&
    !process.env.VITEST;

  if (hasUsableKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (params.photoBase64 && params.photoMimeType) {
        const cleanBase64 = params.photoBase64.replace(/^data:image\/\w+;base64,/, '');
        parts.push({
          inlineData: {
            mimeType: params.photoMimeType,
            data: cleanBase64,
          },
        });
      }
      parts.push({
        text: `${assetContext}\nUser report: ${params.description}\nClassify into category, severity, departmentCode (FAC, ELEC, IT, HOSTEL, ACAD), confidence (0-1), and a 1-sentence rationale.`,
      });

      const aiCall = ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are CampusOne Operations Triage. Return strict JSON classifying campus maintenance issues accurately. Keep rationale under 180 characters.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                description:
                  'One of: plumbing, electrical, hvac, it_av, accessibility, structural, safety',
              },
              severity: {
                type: Type.STRING,
                description: 'One of: low, medium, high, critical',
              },
              departmentCode: {
                type: Type.STRING,
                description: 'One of: FAC, ELEC, IT, HOSTEL, ACAD',
              },
              confidence: { type: Type.NUMBER },
              rationale: { type: Type.STRING },
            },
            required: [
              'category',
              'severity',
              'departmentCode',
              'confidence',
              'rationale',
            ],
          },
        },
      });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini triage timeout')), 3500)
      );

      const response = await Promise.race([aiCall, timeoutPromise]);
      const parsedJson = JSON.parse((response.text ?? '{}').trim());
      const validated = aiOutputSchema.parse(parsedJson);
      const dept = resolveDept(validated.departmentCode);

      return {
        category: validated.category,
        severity: validated.severity,
        departmentCode: dept.departmentCode,
        departmentId: dept.departmentId,
        departmentName: dept.departmentName,
        source: 'gemini',
        confidence: Number(validated.confidence.toFixed(2)),
        rationale: validated.rationale,
      };
    } catch {
      // Fall back cleanly to deterministic rule triage when AI is slow or unavailable
    }
  }

  const fallback = ruleBasedTriage({
    description: params.description,
    assetCategory,
    isAccessibilityCritical,
  });
  const dept = resolveDept(fallback.departmentCode);

  return {
    ...fallback,
    departmentCode: dept.departmentCode,
    departmentId: dept.departmentId,
    departmentName: dept.departmentName,
  };
}
