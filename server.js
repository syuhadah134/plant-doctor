import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

if (!process.env.GEMINI_API_KEY) {
  console.warn('Warning: GEMINI_API_KEY is not set in .env');
}

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
      },
    },
  })
);

app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowedMimeTypes = new Set(['image/jpeg', 'image/jpg', 'image/png']);
    const allowedExt = new Set(['.jpg', '.jpeg', '.png']);
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!allowedMimeTypes.has(file.mimetype.toLowerCase()) || !allowedExt.has(ext)) {
      return cb(new Error('INVALID_FILE_TYPE'));
    }
    cb(null, true);
  },
});

function detectVerifiedImageMime(buffer) {
  if (!buffer || buffer.length < 8) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) return 'image/png';
  return null;
}

const plantDiagnosisSchema = {
  type: Type.OBJECT,
  properties: {
    isPlant: { type: Type.BOOLEAN },
    nonPlantReason: { type: Type.STRING },
    plantIdentification: {
      type: Type.OBJECT,
      properties: {
        commonName: { type: Type.STRING },
        scientificName: { type: Type.STRING },
        confidence: { type: Type.STRING },
        notes: { type: Type.STRING },
      },
      required: ['commonName', 'scientificName', 'confidence', 'notes'],
    },
    healthSummary: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING },
        headline: { type: Type.STRING },
        summary: { type: Type.STRING },
      },
      required: ['status', 'headline', 'summary'],
    },
    visibleSymptoms: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          symptom: { type: Type.STRING },
          affectedArea: { type: Type.STRING },
          severity: { type: Type.STRING },
        },
        required: ['symptom', 'affectedArea', 'severity'],
      },
    },
    possibleProblems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          problemName: { type: Type.STRING },
          likelihood: { type: Type.STRING },
          explanation: { type: Type.STRING },
          causes: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['problemName', 'likelihood', 'explanation', 'causes'],
      },
    },
    careRecommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING },
          priority: { type: Type.STRING },
          action: { type: Type.STRING },
          details: { type: Type.STRING },
        },
        required: ['category', 'priority', 'action', 'details'],
      },
    },
    preventionTips: { type: Type.ARRAY, items: { type: Type.STRING } },
    disclaimer: { type: Type.STRING },
  },
  required: [
    'isPlant', 'nonPlantReason', 'plantIdentification', 'healthSummary',
    'visibleSymptoms', 'possibleProblems', 'careRecommendations', 'preventionTips', 'disclaimer'
  ],
};

app.post('/api/analyze', (req, res) => {
  upload.single('plantImage')(req, res, async (uploadErr) => {
    if (uploadErr) {
      if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'Image is too large. Max size is 10 MB.' });
      }
      if (uploadErr.message === 'INVALID_FILE_TYPE') {
        return res.status(400).json({ error: 'Please upload a valid JPG, JPEG, or PNG image.' });
      }
      return res.status(400).json({ error: 'Unable to process uploaded file.' });
    }

    if (!ai) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is missing in your .env file.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a plant photo first.' });
    }

    const verifiedMimeType = detectVerifiedImageMime(req.file.buffer);
    if (!verifiedMimeType) {
      return res.status(400).json({ error: 'File is not a valid JPG or PNG image.' });
    }

    const userNotes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';

    try {
      const prompt = [
        'Analyze this uploaded photo for Blooming Oasis AI Plant Doctor.',
        '1. Verify whether the photo depicts a plant. If not, set isPlant to false and explain in nonPlantReason.',
        '2. Identify the plant species if possible.',
        '3. Detect visible symptoms.',
        '4. Explain possible plant health problems and causes.',
        '5. Provide practical care recommendations.',
        '6. Provide long-term prevention tips.',
        userNotes ? `User context: "${userNotes}"` : 'No extra user notes provided.',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [
          { inlineData: { mimeType: verifiedMimeType, data: req.file.buffer.toString('base64') } },
          { text: prompt },
        ],
        config: {
          systemInstruction: 'You are the senior horticulturist for Blooming Oasis. Be warm, accurate, and base your findings strictly on visual evidence.',
          responseMimeType: 'application/json',
          responseSchema: plantDiagnosisSchema,
        },
      });

      const cleanedJson = (response.text || '').trim()
        .replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '');

      return res.json({ success: true, diagnosis: JSON.parse(cleanedJson) });
    } catch (err) {
      console.error('Gemini error:', err);
      const status = err?.status || err?.code;
      if (status === 429) return res.status(429).json({ error: 'AI service busy. Please wait a moment and try again.' });
      if (status === 401 || status === 403) return res.status(500).json({ error: 'Invalid GEMINI_API_KEY in .env file.' });
      return res.status(502).json({ error: 'Unable to complete analysis right now. Please try again.' });
    }
  });
});

app.listen(PORT, () => {
  console.log(`Blooming Oasis AI Plant Doctor running at http://localhost:${PORT}`);
});