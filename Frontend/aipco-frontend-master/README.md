# AIPCO - AI-Powered End-to-End Pricing, Policy & Costing Assistant

Web app chat AI dengan webhook integration ke n8n.

## Fitur

- ✅ Multi chat session dengan UUID otomatis
- ✅ Riwayat chat tersimpan di browser (localStorage)
- ✅ Riwayat temporary 7 hari (auto-delete)
- ✅ Rename & delete session
- ✅ File upload (PDF, DOCX, PPTX)
- ✅ File attachment dari AI response (auto-detect URL)
- ✅ Download chat sebagai PDF
- ✅ Tailwind CSS design
- ✅ Webhook integration dengan n8n

## ⚡ Setup

1. Copy `.env.example` ke `.env`:
```bash
cp .env.example .env
```

2. Update `.env` dengan konfigurasi:
   - `WEBHOOK_URL` - URL webhook n8n
   - `WEBHOOK_API_KEY` - API key untuk webhook

3. Install dependencies:
```bash
npm install
```

4. Run development server:
```bash
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) di browser.

## 🚀 Build Production

```bash
npm run build
npm start
```

## 📦 Deploy

### Docker
```bash
docker build -t aipco-frontend .
docker run -p 5467:5467 aipco-frontend
```

### Manual Server
```bash
npm run build
npm start
# Atau gunakan PM2:
pm2 start npm --name "aipco" -- start
```

## Struktur Folder

```
├── app/
│   ├── api/
│   │   └── webhook/
│   │       └── route.ts       # API proxy untuk webhook n8n
│   ├── globals.css            # Tailwind CSS + custom colors
│   ├── layout.tsx             # Root layout
│   ├── loading.tsx            # Loading spinner
│   └── page.tsx               # Halaman utama chat (all-in-one)
├── components/
│   └── FileAttachment.tsx     # Komponen file attachment card
├── lib/
│   └── sessions.ts            # Multi-session & history management
├── .env.example
├── Dockerfile
└── package.json
```

## Tech Stack

- Next.js 14 (App Router)
- TypeScript
- Tailwind CSS v4
- html2pdf.js
- Axios
- UUID
