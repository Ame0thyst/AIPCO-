import { NextRequest, NextResponse } from 'next/server';

const WEBHOOK_URL = process.env.WEBHOOK_URL || '';
const API_KEY = process.env.WEBHOOK_API_KEY || '';

// --- Rate Limiting (in-memory, per IP, 20 req/min) ---
const RATE_LIMIT = 20;
const RATE_WINDOW = 60 * 1000;
const ipMap = new Map<string, { count: number; reset: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = ipMap.get(ip);
  if (!entry || now > entry.reset) {
    ipMap.set(ip, { count: 1, reset: now + RATE_WINDOW });
    return false;
  }
  entry.count++;
  return entry.count > RATE_LIMIT;
}

// --- File Validation ---
const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'doc', 'pptx', 'ppt'];
const ALLOWED_MIMES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint',
];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

// Magic bytes for file type verification
const MAGIC_BYTES: Record<string, number[]> = {
  pdf: [0x25, 0x50, 0x44, 0x46],       // %PDF
  docx: [0x50, 0x4B, 0x03, 0x04],      // PK (ZIP-based)
  pptx: [0x50, 0x4B, 0x03, 0x04],      // PK (ZIP-based)
  doc: [0xD0, 0xCF, 0x11, 0xE0],       // OLE compound
  ppt: [0xD0, 0xCF, 0x11, 0xE0],       // OLE compound
};

function validateMagicBytes(buffer: ArrayBuffer, ext: string): boolean {
  const expected = MAGIC_BYTES[ext];
  if (!expected) return true;
  const bytes = new Uint8Array(buffer).slice(0, expected.length);
  return expected.every((b, i) => bytes[i] === b);
}

function validateFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!ALLOWED_EXTENSIONS.includes(ext)) return `File type .${ext} not allowed`;
  if (!ALLOWED_MIMES.includes(file.type)) return `MIME type ${file.type} not allowed`;
  if (file.size > MAX_FILE_SIZE) return `File too large (max 10MB)`;
  return null;
}

// --- Response Handler ---
async function forwardResponse(response: Response) {
  const status = response.status;
  const contentType = response.headers.get('content-type') || '';

  if (!response.ok) {
    const errBody = await response.text();
    console.error('[webhook] n8n error:', errBody);
    return NextResponse.json(
      { output: 'Maaf, webhook belum aktif. Pastikan workflow n8n sudah di-activate.' },
      { status },
    );
  }

  if (!contentType.includes('application/json')) {
    const buf = await response.arrayBuffer();
    const disposition = response.headers.get('content-disposition') || '';
    const matchName = disposition.match(/filename="?(.+?)"?$/)?.[1];
    const base64 = Buffer.from(buf).toString('base64');
    const ext = matchName?.split('.').pop() || '';
    return NextResponse.json({
      output: '',
      files: [{
        fileName: matchName || `download.${ext || 'bin'}`,
        mimeType: contentType,
        data: base64,
      }],
    });
  }

  const data = await response.json();
  return NextResponse.json(data);
}

// --- POST Handler ---
export async function POST(request: NextRequest) {
  // Rate limit check
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { output: 'Terlalu banyak request. Silakan tunggu sebentar.' },
      { status: 429 },
    );
  }

  try {
    const reqContentType = request.headers.get('content-type') || '';

    if (reqContentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;

      // Validate file
      if (file) {
        const error = validateFile(file);
        if (error) {
          return NextResponse.json({ output: error }, { status: 400 });
        }
        // Check magic bytes
        const buf = await file.arrayBuffer();
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        if (!validateMagicBytes(buf, ext)) {
          return NextResponse.json({ output: 'File content does not match extension' }, { status: 400 });
        }
        // Rebuild formData with validated file
        const newForm = new FormData();
        newForm.append('file', new Blob([buf], { type: file.type }), file.name);
        const sessionId = formData.get('sessionId');
        const chatInput = formData.get('chatInput');
        if (typeof sessionId === 'string') newForm.append('sessionId', sessionId);
        if (typeof chatInput === 'string') newForm.append('chatInput', chatInput);
        newForm.append('action', 'sendMessage');

        const response = await fetch(WEBHOOK_URL, {
          method: 'POST',
          headers: { 'X-API-KEY': API_KEY },
          body: newForm,
        });
        return forwardResponse(response);
      }

      // No file, just forward
      formData.append('action', 'sendMessage');
      const response = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'X-API-KEY': API_KEY },
        body: formData,
      });
      return forwardResponse(response);
    }

    // JSON request — validate fields
    const raw = await request.text();
    if (raw.length > 10 * 1024) {
      return NextResponse.json({ output: 'Request body too large' }, { status: 413 });
    }

    const body = JSON.parse(raw);
    const { sessionId, chatInput } = body;

    if (typeof sessionId !== 'string' || typeof chatInput !== 'string') {
      return NextResponse.json({ output: 'Invalid request format' }, { status: 400 });
    }

    const response = await fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': API_KEY,
      },
      body: JSON.stringify({ sessionId, action: 'sendMessage', chatInput }),
    });
    return forwardResponse(response);
  } catch (error: any) {
    console.error('[webhook] Error:', error.message);
    return NextResponse.json(
      { output: 'Terjadi kesalahan saat menghubungi webhook. Silakan coba lagi.' },
      { status: 500 },
    );
  }
}
