'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  getAllSessions,
  getActiveSessionId,
  setActiveSessionId,
  createNewSession,
  getSessionById,
  deleteSession,
  addMessageToSession,
  updateSession,
  clearAllSessions,
  ChatSession,
  ChatMessage as ChatMessageType,
  ChatFile,
} from '@/lib/sessions';
import FileAttachment from '@/components/FileAttachment';
import { v4 as uuidv4 } from 'uuid';

// Regex to detect URLs in AI response text
const URL_REGEX = /https?:\/\/[^\s)\]>"']+/g;

const EXT_MAP: Record<string, string> = {
  xlsx: 'xlsx', xls: 'xls', csv: 'csv',
  pdf: 'pdf',
  docx: 'docx', doc: 'doc',
  pptx: 'pptx', ppt: 'ppt',
  zip: 'zip', rar: 'rar',
  png: 'png', jpg: 'jpg', jpeg: 'jpg',
};

function guessFileType(url: string): string {
  const lower = url.toLowerCase();
  for (const [ext, type] of Object.entries(EXT_MAP)) {
    if (lower.includes(`.${ext}`)) return type;
  }
  // Google Drive / Sheets / Docs heuristics
  if (lower.includes('spreadsheet') || lower.includes('sheets.google')) return 'xlsx';
  if (lower.includes('document') || lower.includes('docs.google')) return 'docx';
  if (lower.includes('presentation') || lower.includes('slides.google')) return 'pptx';
  if (lower.includes('drive.google')) return 'file';
  return 'file';
}

function guessFileName(url: string, fileType: string): string {
  const lower = url.toLowerCase();
  if (!lower.includes('google.com') && !lower.includes('drive.google')) {
    try {
      const pathname = new URL(url).pathname;
      const segments = pathname.split('/').filter(Boolean);
      const last = segments[segments.length - 1];
      if (last && last.includes('.')) return decodeURIComponent(last);
    } catch {}
  }
  const now = new Date();
  const date = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const ext = fileType === 'file' ? '' : `.${fileType}`;
  return `Laporan_Juklak_RAB_${date}${ext}`;
}

function toGoogleExportUrl(url: string, fileType: string): string {
  const sheetsMatch = url.match(/docs\.google\.com\/spreadsheets\/d\/([^/]+)/);
  if (sheetsMatch) {
    const fmt = fileType === 'csv' ? 'csv' : 'xlsx';
    return `https://docs.google.com/spreadsheets/d/${sheetsMatch[1]}/export?format=${fmt}`;
  }
  const docsMatch = url.match(/docs\.google\.com\/document\/d\/([^/]+)/);
  if (docsMatch) return `https://docs.google.com/document/d/${docsMatch[1]}/export?format=docx`;
  const slidesMatch = url.match(/docs\.google\.com\/presentation\/d\/([^/]+)/);
  if (slidesMatch) return `https://docs.google.com/presentation/d/${slidesMatch[1]}/export/pptx`;
  const driveMatch = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (driveMatch) return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  return url;
}

function extractFilesFromText(text: string): { cleanText: string; files: ChatFile[] } {
  const urls = text.match(URL_REGEX) || [];
  const files: ChatFile[] = [];
  let cleanText = text;

  for (const url of urls) {
    const fileType = guessFileType(url);
    const fileName = guessFileName(url, fileType);
    const downloadUrl = toGoogleExportUrl(url, fileType);
    files.push({ fileName, fileUrl: downloadUrl, fileType, openUrl: url });
    cleanText = cleanText.replace(new RegExp(`\\[([^\\]]*?)\\]\\(${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'g'), '$1');
    cleanText = cleanText.replace(url, '');
  }

  cleanText = cleanText.replace(/\n{3,}/g, '\n\n').trim();
  return { cleanText, files };
}

const SvgClipboard = () => (
  <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 24 24" fill="none" stroke="#364C84" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"/>
    <rect x="9" y="3" width="6" height="4" rx="1"/>
    <path d="M9 14l2 2 4-4"/>
  </svg>
);
const SvgReport = () => (
  <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 24 24" fill="none" stroke="#364C84" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
    <polyline points="14 2 14 8 20 8"/>
    <line x1="16" y1="13" x2="8" y2="13"/>
    <line x1="16" y1="17" x2="8" y2="17"/>
    <line x1="10" y1="9" x2="8" y2="9"/>
  </svg>
);
const SvgBulb = () => (
  <svg className="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 24 24" fill="none" stroke="#364C84" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18h6M10 22h4"/>
    <path d="M12 2a7 7 0 00-4 12.7V17h8v-2.3A7 7 0 0012 2z"/>
  </svg>
);

function renderMarkdown(text: string): string {
  // Table detection
  const lines = text.split('\n');
  const out: string[] = [];
  let inTable = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('|') && line.endsWith('|')) {
      if (/^[|\s:-]+$/.test(line)) continue; // skip separator row
      const cells = line.split('|').filter(c => c.trim() !== '').map(c => c.trim());
      if (!inTable) {
        out.push('<table class="border-collapse text-xs my-1 w-full">');
        out.push('<tr>' + cells.map(c => `<th class="border border-tea/40 bg-tea/20 px-2 py-1 text-left font-semibold">${c}</th>`).join('') + '</tr>');
        inTable = true;
      } else {
        out.push('<tr>' + cells.map(c => `<td class="border border-tea/40 px-2 py-1">${c}</td>`).join('') + '</tr>');
      }
    } else {
      if (inTable) { out.push('</table>'); inTable = false; }
      out.push(line);
    }
  }
  if (inTable) out.push('</table>');

  return out.join('\n')
    .replace(/^---+$/gm, '')
    .replace(/^#{1,6}\s*(.+)$/gm, '<p class="font-bold mt-2 mb-0.5">$1</p>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code class="bg-black/5 px-1 py-0.5 rounded text-[11px]">$1</code>')
    .replace(/^[-•] (.+)$/gm, '<li class="ml-4 list-disc leading-snug">$1</li>')
    .replace(/^\d+\.\s(.+)$/gm, '<li class="ml-4 list-decimal leading-snug">$1</li>')
    .replace(/\n{2,}/g, '<br/>')
    .replace(/\n/g, '');
}

const suggestions = [
  { icon: <SvgClipboard />, text: 'Buatkan to-do list untuk validasi RAB proyek' },
  { icon: <SvgReport />, text: 'Generate laporan ringkasan RAB' },
  { icon: <SvgBulb />, text: 'Bagaimana cara kerja validasi RAB dengan AI?' },
];

export default function Home() {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const allSessions = getAllSessions();
      const activeId = getActiveSessionId();
      const found = activeId ? allSessions.find(s => s.id === activeId) : null;
      if (found) {
        setSessions(allSessions);
        setActiveSession(found);
      } else {
        const ns = createNewSession();
        setSessions(getAllSessions());
        setActiveSession(ns);
      }
    } catch {
      const ns = createNewSession();
      setSessions(getAllSessions());
      setActiveSession(ns);
    }
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNewChat = () => {
    const ns = createNewSession();
    setSessions(getAllSessions());
    setActiveSession(ns);
    setInput('');
  };

  const handleSelectSession = (id: string) => {
    const s = getSessionById(id);
    if (s) { setActiveSession(s); setActiveSessionId(id); }
  };

  const handleDeleteSession = (id: string) => {
    setMenuOpen(null);
    setDeleteTarget(id);
  };

  const handleRenameStart = (id: string) => {
    const s = getSessionById(id);
    setMenuOpen(null);
    setRenameTarget(id);
    setRenameValue(s?.title || '');
  };

  const confirmRename = () => {
    if (!renameTarget || !renameValue.trim()) return;
    updateSession(renameTarget, { title: renameValue.trim() });
    setSessions(getAllSessions());
    if (activeSession?.id === renameTarget) setActiveSession(getSessionById(renameTarget));
    setRenameTarget(null);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const newId = deleteSession(deleteTarget);
    setSessions(getAllSessions());
    if (activeSession?.id === deleteTarget) {
      if (newId) { setActiveSession(getSessionById(newId)); }
      else { const ns = createNewSession(); setSessions(getAllSessions()); setActiveSession(ns); }
    }
    setDeleteTarget(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setAttachedFile(file);
    e.target.value = '';
  };

  const handleSend = async (content: string) => {
    if (!activeSession || (!content.trim() && !attachedFile)) return;
    const file = attachedFile;
    const msgParts: string[] = [];
    if (file) msgParts.push(`📎 ${file.name}`);
    if (content.trim()) msgParts.push(content.trim());
    const userMsg: ChatMessageType = { id: uuidv4(), role: 'user', content: msgParts.join('\n'), timestamp: Date.now() };
    addMessageToSession(activeSession.id, userMsg);
    setActiveSession(getSessionById(activeSession.id));
    setSessions(getAllSessions());
    setInput('');
    setAttachedFile(null);
    setLoading(true);
    try {
      let res: Response;
      if (file) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('sessionId', activeSession.id);
        formData.append('chatInput', content.trim());
        res = await fetch('/api/webhook', { method: 'POST', body: formData });
      } else {
        res = await fetch('/api/webhook', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: activeSession.id, chatInput: content.trim() }),
        });
      }
      const data = await res.json();
      const result = Array.isArray(data) ? data[0] : data;
      const nested = typeof result.output === 'object' && result.output !== null ? result.output : result;
      const rawContent = (typeof nested.output === 'string' ? nested.output : nested.message) || (typeof result.output === 'string' ? result.output : result.message) || '';
      const files: ChatFile[] = [];

      // 1) Handle explicit files array from n8n
      if (result.files && Array.isArray(result.files)) {
        for (const f of result.files) {
          if (f.data) {
            const byteChars = atob(f.data);
            const byteArr = new Uint8Array(byteChars.length);
            for (let i = 0; i < byteChars.length; i++) byteArr[i] = byteChars.charCodeAt(i);
            const blob = new Blob([byteArr], { type: f.mimeType || 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            const ext = f.fileName?.split('.').pop() || '';
            const size = blob.size < 1024 * 1024
              ? `${(blob.size / 1024).toFixed(0)} KB`
              : `${(blob.size / (1024 * 1024)).toFixed(1)} MB`;
            files.push({ fileName: f.fileName || 'download', fileUrl: url, fileSize: size, fileType: ext });
          } else if (f.url || f.fileUrl) {
            const ext = f.fileName?.split('.').pop() || '';
            files.push({ fileName: f.fileName || 'download', fileUrl: f.url || f.fileUrl, fileSize: f.fileSize, fileType: ext });
          }
        }
      }

      // 2) Auto-detect URLs in text → extract as file cards
      const { cleanText, files: extractedFiles } = extractFilesFromText(rawContent);
      files.push(...extractedFiles);

      const aiMsg: ChatMessageType = {
        id: uuidv4(),
        role: 'assistant',
        content: cleanText || (files.length > 0 ? '📥 File berhasil di-generate:' : 'Tidak ada respons'),
        timestamp: Date.now(),
        files: files.length > 0 ? files : undefined,
      };
      addMessageToSession(activeSession.id, aiMsg);
      setActiveSession(getSessionById(activeSession.id));
      setSessions(getAllSessions());
    } catch {
      addMessageToSession(activeSession.id, { id: uuidv4(), role: 'assistant', content: 'Maaf, terjadi kesalahan. Silakan coba lagi.', timestamp: Date.now() });
      setActiveSession(getSessionById(activeSession.id));
    } finally { setLoading(false); }
  };

  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); handleSend(input); };
  const hasMessages = activeSession && activeSession.messages.length > 0;
  const acceptTypes = '.pdf,.pptx,.ppt,.docx,.doc';

  const handleDownloadPdf = async () => {
    if (!activeSession || activeSession.messages.length === 0) return;
    const { default: jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const pw = 210, ph = 297, mx = 15, my = 15;
    const cw = pw - mx * 2;
    let y = my;

    const strip = (s: string) =>
      s.replace(/[\u{1F000}-\u{1FFFF}\u{2300}-\u{27BF}\u{2B50}-\u{2BFF}\u{FE00}-\u{FEFF}\u{200D}\u{20E3}\u{E0020}-\u{E007F}\u{2600}-\u{26FF}]/gu, '')
       .replace(/^---+$/gm, '')
       .replace(/^#{1,6}\s*/gm, '')
       .replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1')
       .replace(/`([^`]+)`/g, '$1')
       .replace(/^[-•]\s/gm, '  - ')
       .replace(/[\u2010-\u2015\u2212]/g, '-')
       .replace(/[\u2018\u2019]/g, "'")
       .replace(/[\u201C\u201D]/g, '"')
       .replace(/\u2026/g, '...')
       .replace(/[^\x00-\x7F]/g, (c) => c.charCodeAt(0) > 255 ? '' : c)
       .replace(/\n{3,}/g, '\n\n')
       .replace(/  +/g, ' ').trim();

    const newPage = () => { doc.addPage(); y = my; };

    // Header
    doc.setFontSize(16); doc.setTextColor(54, 76, 132); doc.setFont('helvetica', 'bold');
    doc.text('AIPCO Chat Session', mx, y); y += 7;
    doc.setFontSize(9); doc.setTextColor(107, 117, 72); doc.setFont('helvetica', 'normal');
    doc.text(strip(activeSession.title), mx, y); y += 4;
    doc.text(new Date(activeSession.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }), mx, y); y += 4;
    doc.setDrawColor(200, 214, 155); doc.setLineWidth(0.5); doc.line(mx, y, pw - mx, y); y += 6;

    for (const msg of activeSession.messages) {
      const isUser = msg.role === 'user';
      const time = new Date(msg.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      const clean = strip(msg.content);

      if (y + 15 > ph - my) newPage();
      doc.setFontSize(8); doc.setFont('helvetica', 'bold');
      doc.setTextColor(isUser ? 54 : 52, isUser ? 76 : 59, isUser ? 132 : 27);
      doc.text(`${isUser ? 'Anda' : 'AIPCO AI'} (${time})`, mx, y); y += 5;

      const contentLines = clean.split('\n');
      const hasTable = contentLines.some(l => { const t = l.trim(); return t.startsWith('|') && t.endsWith('|'); });

      if (!hasTable) {
        // roundedRect box
        doc.setFontSize(9);
        const rawLines = doc.splitTextToSize(clean.replace(/\./g, '\u00B7'), cw - 8) as string[];
        const pdfLines = rawLines.map((l: string) => l.replace(/\u00B7/g, '.'));
        const lineH = doc.getLineHeight() / doc.internal.scaleFactor;
        const boxH = pdfLines.length * lineH + 4;
        if (y + boxH + 2 > ph - my) newPage();
        if (boxH <= ph - my - y) {
          doc.setFillColor(isUser ? 224 : 246, isUser ? 233 : 248, isUser ? 243 : 238);
          doc.setDrawColor(isUser ? 54 : 200, isUser ? 76 : 214, isUser ? 132 : 155);
          doc.roundedRect(mx, y, cw, boxH, 2, 2, 'FD');
          doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(52, 59, 27);
          for (let i = 0; i < pdfLines.length; i++) {
            doc.text(pdfLines[i], mx + 4, y + 4 + i * lineH);
          }
          y += boxH;
        } else {
          doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(52, 59, 27);
          for (let i = 0; i < pdfLines.length; i++) {
            if (y + lineH + 2 > ph - my) newPage();
            doc.setFillColor(isUser ? 224 : 246, isUser ? 233 : 248, isUser ? 243 : 238);
            doc.rect(mx, y - 1, cw, lineH + 1, 'F');
            doc.setDrawColor(isUser ? 54 : 200, isUser ? 76 : 214, isUser ? 132 : 155);
            doc.setLineWidth(0.8);
            doc.line(mx, y - 1, mx, y + lineH);
            doc.setTextColor(52, 59, 27);
            doc.text(pdfLines[i], mx + 4, y + 2);
            y += lineH;
          }
        }
      } else {
        // Message with table: roundedRect for text, autoTable for tables
        let textBuf: string[] = [];
        let tableBuf: string[] = [];

        const flushText = () => {
          const joined = textBuf.join('\n').trim();
          textBuf = [];
          if (!joined) return;
          doc.setFontSize(9);
          const rawLines = doc.splitTextToSize(joined.replace(/\./g, '\u00B7'), cw - 8) as string[];
          const lines = rawLines.map((l: string) => l.replace(/\u00B7/g, '.'));
          const lineH = doc.getLineHeight() / doc.internal.scaleFactor;
          const boxH = lines.length * lineH + 4;
          if (y + boxH + 2 > ph - my) newPage();
          if (boxH <= ph - my - y) {
            doc.setFillColor(isUser ? 224 : 246, isUser ? 233 : 248, isUser ? 243 : 238);
            doc.setDrawColor(isUser ? 54 : 200, isUser ? 76 : 214, isUser ? 132 : 155);
            doc.roundedRect(mx, y, cw, boxH, 2, 2, 'FD');
            doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(52, 59, 27);
            for (let i = 0; i < lines.length; i++) {
              doc.text(lines[i], mx + 4, y + 4 + i * lineH);
            }
            y += boxH;
          } else {
            doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(52, 59, 27);
            for (let i = 0; i < lines.length; i++) {
              if (y + lineH + 2 > ph - my) newPage();
              doc.setFillColor(isUser ? 224 : 246, isUser ? 233 : 248, isUser ? 243 : 238);
              doc.rect(mx, y - 1, cw, lineH + 1, 'F');
              doc.setDrawColor(isUser ? 54 : 200, isUser ? 76 : 214, isUser ? 132 : 155);
              doc.setLineWidth(0.8);
              doc.line(mx, y - 1, mx, y + lineH);
              doc.setTextColor(52, 59, 27);
              doc.text(lines[i], mx + 4, y + 2);
              y += lineH;
            }
          }
          y += 2;
        };

        const flushTable = () => {
          if (tableBuf.length === 0) return;
          const rows = tableBuf.filter(l => !/^[|\s:-]+$/.test(l))
            .map(l => l.split('|').filter(c => c.trim()).map(c => c.trim()));
          tableBuf = [];
          if (rows.length === 0) return;
          autoTable(doc, {
            startY: y,
            margin: { left: mx, right: mx },
            head: [rows[0]], body: rows.slice(1),
            styles: { fontSize: 7, cellPadding: 1.5, textColor: [52, 59, 27] },
            headStyles: { fillColor: [200, 214, 155], textColor: [54, 76, 132], fontStyle: 'bold' },
            alternateRowStyles: { fillColor: [246, 248, 238] },
            theme: 'grid',
          });
          y = (doc as any).lastAutoTable.finalY + 2;
        };

        for (const line of contentLines) {
          const t = line.trim();
          if (t.startsWith('|') && t.endsWith('|')) {
            if (tableBuf.length === 0) flushText();
            tableBuf.push(t);
          } else {
            if (tableBuf.length > 0) flushTable();
            textBuf.push(line);
          }
        }
        flushTable();
        flushText();
      }

      y += 5;
    }

    const fileName = `AIPCO_Chat_${activeSession.title.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 30)}.pdf`;
    doc.save(fileName);
  };

  return (
    <div className="flex h-screen bg-gradient-to-b from-ivory via-vanilla-light to-tea-light font-[Inter,sans-serif]">

      {/* ── Sidebar ── */}
      <aside className={`${sidebarOpen ? 'w-72' : 'w-0'} transition-all duration-300 overflow-hidden flex-shrink-0 bg-white border-r border-tea flex flex-col`}>
        <div className="p-4 flex items-center justify-between min-w-[288px]">
          <span className="font-bold text-celtic text-sm tracking-wide">Chat History</span>
          <button onClick={handleNewChat} className="w-8 h-8 rounded-xl bg-celtic text-white text-lg flex items-center justify-center hover:bg-celtic-dark transition">+</button>
        </div>
        <div className="border-t border-tea/60" />
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {sessions.map((s) => (
            <div key={s.id} className="relative">
              <button
                onClick={() => handleSelectSession(s.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition group flex items-center justify-between ${
                  s.id === activeSession?.id
                    ? 'bg-tea/40 text-drab font-semibold border border-tea'
                    : 'text-drab-muted hover:bg-ivory'
                }`}
              >
                <span className="truncate flex-1">{s.title}</span>
                <span
                  onClick={(e) => { e.stopPropagation(); setMenuOpen(menuOpen === s.id ? null : s.id); }}
                  className="opacity-0 group-hover:opacity-100 text-drab-muted hover:text-celtic ml-1 transition font-bold w-7 h-7 flex items-center justify-center rounded-lg hover:bg-tea/30 text-base"
                >⋮</span>
              </button>
              {menuOpen === s.id && (
                <div ref={menuRef} className="absolute right-2 top-9 z-50 bg-white border-2 border-tea/60 rounded-xl shadow-lg py-1 w-36">
                  <button onClick={() => handleRenameStart(s.id)} className="w-full text-left px-3 py-2 text-xs text-drab hover:bg-tea/20 transition flex items-center gap-2">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.83 2.83 0 114 4L7.5 20.5 2 22l1.5-5.5Z"/></svg> Rename
                  </button>
                  <button onClick={() => handleDeleteSession(s.id)} className="w-full text-left px-3 py-2 text-xs text-red-500 hover:bg-red-50 transition flex items-center gap-2">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg> Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="border-t border-tea/60 p-3">
          <p className="text-xs text-drab-muted text-center">🔒 Auto-delete in 7 days</p>
        </div>
      </aside>

      {/* ── Rename Modal ── */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm" onClick={() => setRenameTarget(null)}>
          <div className="bg-white rounded-2xl p-5 sm:p-6 w-72 sm:w-80 shadow-xl border-2 border-tea/60" onClick={(e) => e.stopPropagation()}>
            <p className="text-drab font-semibold text-sm sm:text-base mb-3">Rename chat</p>
            <input
              type="text" value={renameValue} onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && confirmRename()}
              autoFocus
              className="w-full border-2 border-celtic/30 rounded-xl px-3 py-2 text-sm text-drab outline-none focus:border-celtic transition mb-4"
            />
            <div className="flex gap-2">
              <button onClick={() => setRenameTarget(null)} className="flex-1 py-2 rounded-xl border-2 border-tea text-drab text-xs sm:text-sm font-medium hover:bg-tea/20 transition">Cancel</button>
              <button onClick={confirmRename} disabled={!renameValue.trim()} className="flex-1 py-2 rounded-xl bg-celtic text-white text-xs sm:text-sm font-medium hover:bg-celtic-dark disabled:opacity-30 transition">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete Modal ── */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm" onClick={() => setDeleteTarget(null)}>
          <div className="bg-white rounded-2xl p-5 sm:p-6 w-72 sm:w-80 shadow-xl border-2 border-tea/60" onClick={(e) => e.stopPropagation()}>
            <p className="text-drab font-semibold text-sm sm:text-base mb-1">Delete this chat?</p>
            <p className="text-drab-muted text-xs sm:text-sm mb-5">This action cannot be undone.</p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteTarget(null)} className="flex-1 py-2 rounded-xl border-2 border-tea text-drab text-xs sm:text-sm font-medium hover:bg-tea/20 transition">Cancel</button>
              <button onClick={confirmDelete} className="flex-1 py-2 rounded-xl bg-red-500 text-white text-xs sm:text-sm font-medium hover:bg-red-600 transition">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Main ── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Header */}
        <header className="flex items-center justify-between px-4 sm:px-6 py-2 sm:py-3 border-b-2 border-transparent hover:border-celtic hover:bg-white/50 hover:backdrop-blur-sm transition-all duration-300">
          <div className="flex items-center gap-2 sm:gap-3">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-celtic hover:bg-tea/30 flex items-center justify-center transition">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
            </button>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-celtic flex items-center justify-center overflow-hidden">
                <img src="/logo.svg" alt="AIPCO" className="w-5 h-5 sm:w-6 sm:h-6 object-contain" />
              </div>
              <span className="font-bold text-celtic text-xs sm:text-sm tracking-wide">AIPCO</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {hasMessages && (
              <button onClick={handleDownloadPdf} title="Download chat as PDF" className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-celtic hover:bg-tea/30 flex items-center justify-center transition">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
              </button>
            )}
            <button
              onClick={async () => { await fetch('/api/logout', { method: 'POST' }); router.push('/login'); }}
              title="Logout"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-celtic hover:bg-red-50 hover:text-red-500 flex items-center justify-center transition"
            >
              <svg className="w-4 h-4 sm:w-5 sm:h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            </button>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#364C84] flex items-center justify-center overflow-hidden shadow-[0_4px_15px_rgba(54,76,132,0.4)]">
              <svg className="w-full h-full" viewBox="0 0 24 24" fill="white" stroke="none"><defs><clipPath id="circleClip"><circle cx="12" cy="12" r="11"/></clipPath></defs><g clipPath="url(#circleClip)"><circle cx="12" cy="8" r="4"/><path d="M4 23c0-4.5 3-6.5 8-6.5s8 2 8 6.5"/></g></svg>
            </div>
          </div>
        </header>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {!hasMessages ? (
            /* ── Welcome Screen ── */
            <div className="flex flex-col items-center px-3 sm:px-4 lg:px-8 pt-1 sm:pt-2 lg:pt-3 pb-4">
              <div className="max-w-xs sm:max-w-md md:max-w-lg lg:max-w-2xl w-full text-center">
                <img src="/logo.svg" alt="AIPCO" className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 mx-auto mb-3 sm:mb-4 object-contain" />
                <div className="mb-4 sm:mb-5 lg:mb-6">
                  <h2 className="text-xs sm:text-sm md:text-base font-medium text-celtic-dark">Welcome to <span className="font-extrabold text-celtic text-base sm:text-lg md:text-xl">AIPCO</span> 👋</h2>
                  <p className="text-celtic-dark text-[10px] sm:text-xs md:text-sm font-medium mt-1">AI-Powered End-to-End Pricing, Policy & Costing Assistant</p>
                </div>
                <h3 className="text-base sm:text-lg md:text-xl lg:text-2xl font-bold text-celtic-dark mb-1 sm:mb-2">What would you like to know?</h3>
                <p className="text-celtic-dark/70 text-[10px] sm:text-xs md:text-sm mb-12 sm:mb-16 lg:mb-20">Use one of the most common prompts below or use your own to begin</p>

                {/* Suggestion Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 mb-4 sm:mb-5 lg:mb-6">
                  {suggestions.map((s, i) => (
                    <button
                      key={i}
                      onClick={() => setInput(s.text)}
                      className={`relative rounded-2xl sm:rounded-3xl p-3 sm:p-4 text-left border-0 transition-all hover:scale-[1.03] shadow-[0_4px_20px_rgba(54,76,132,0.25),0_1px_4px_rgba(54,76,132,0.15)] hover:shadow-[0_8px_30px_rgba(38,54,96,0.35),0_2px_8px_rgba(38,54,96,0.2)] ${
                        i === 0 ? 'bg-[#E7F1A8]' :
                        i === 1 ? 'bg-[#dce8f8]' :
                                  'bg-[#f5f5f0]'
                      }`}
                    >
                      <svg className="absolute top-2.5 right-2.5 w-5 h-5 sm:w-6 sm:h-6 text-celtic rotate-45" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4v6l-2 4h10l-2-4V4"/><line x1="12" y1="16" x2="12" y2="22"/><line x1="8" y1="4" x2="16" y2="4"/></svg>
                      <span className="mb-1 sm:mb-1.5 block [&>svg]:w-5 [&>svg]:h-5 sm:[&>svg]:w-6 sm:[&>svg]:h-6">{s.icon}</span>
                      <p className="text-drab text-[11px] sm:text-xs leading-relaxed font-medium pr-4">{s.text}</p>
                    </button>
                  ))}
                </div>

                {/* Welcome Input */}
                <form onSubmit={handleSubmit}>
                  <div className="flex items-center bg-white border-2 border-celtic/30 rounded-full pl-1 pr-1 py-1 hover:border-celtic focus-within:border-celtic focus-within:shadow-[0_0_0_3px_rgba(54,76,132,0.15)] transition-all">
                    <label htmlFor="file-w" className="cursor-pointer mr-2 sm:mr-3 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-celtic hover:bg-celtic-dark text-white flex items-center justify-center flex-shrink-0 transition">
                      <svg className="w-4 h-4 sm:w-5 sm:h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg>
                      <input id="file-w" type="file" accept={acceptTypes} onChange={handleFileChange} className="hidden" />
                    </label>
                    <div className="flex-1 flex flex-col">
                      {attachedFile && (
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <span className="text-[10px] sm:text-xs bg-tea/30 text-drab px-2 py-0.5 rounded-lg truncate max-w-[200px]">📎 {attachedFile.name}</span>
                          <button type="button" onClick={() => setAttachedFile(null)} className="text-drab-muted hover:text-red-500 text-xs">✕</button>
                        </div>
                      )}
                      <input
                        type="text" value={input} onChange={(e) => setInput(e.target.value)}
                        placeholder="Ask whatever you want..."
                        className="bg-transparent outline-none text-drab placeholder:text-drab-muted/50 text-xs sm:text-sm w-full"
                      />
                    </div>
                    <button type="submit" disabled={(!input.trim() && !attachedFile) || loading}
                      className="w-14 h-8 sm:w-16 sm:h-9 rounded-full bg-celtic text-white flex items-center justify-center hover:bg-celtic-dark disabled:opacity-30 disabled:cursor-not-allowed transition ml-2">
                      <svg className="w-6 h-4 sm:w-7 sm:h-4" viewBox="0 0 32 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h28M20 5l10 7-10 7"/></svg>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          ) : (
            /* ── Chat View ── */
            <div className="flex flex-col h-full">
              <div className="flex-1 overflow-y-auto px-3 sm:px-4 md:px-0">
                <div className="max-w-xs sm:max-w-md md:max-w-lg lg:max-w-2xl mx-auto py-4 sm:py-6 space-y-3 sm:space-y-5">
                  {activeSession!.messages.map((msg) => (
                    <div key={msg.id} className={`flex gap-2 sm:gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                      <div className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden ${
                        msg.role === 'user' ? 'bg-celtic' : 'bg-celtic'
                      }`}>
                        {msg.role === 'user' ? (
                          <svg className="w-full h-full" viewBox="0 0 24 24" fill="white" stroke="none"><defs><clipPath id="uClip"><circle cx="12" cy="12" r="11"/></clipPath></defs><g clipPath="url(#uClip)"><circle cx="12" cy="8" r="4"/><path d="M4 23c0-4.5 3-6.5 8-6.5s8 2 8 6.5"/></g></svg>
                        ) : (
                          <img src="/logo.svg" alt="AIPCO" className="w-4 h-4 sm:w-5 sm:h-5 object-contain" />
                        )}
                      </div>
                      <div className={`max-w-[80%] sm:max-w-[75%] ${msg.role === 'user' ? 'text-right' : ''}`}>
                        <p className="text-[9px] sm:text-[11px] text-drab-muted mb-1">{msg.role === 'user' ? 'Anda' : 'AIPCO AI'}</p>
                        <div className={`inline-block px-3 sm:px-4 py-2 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-celtic text-white rounded-tr-sm whitespace-pre-wrap'
                            : 'bg-white border-2 border-tea/60 text-drab rounded-tl-sm'
                        }`}>
                          {msg.role === 'user' ? msg.content : (
                            <div dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }} />
                          )}
                          {msg.files && msg.files.length > 0 && (
                            <div className="mt-2">
                              {msg.files.map((f, fi) => (
                                <FileAttachment
                                  key={fi}
                                  fileName={f.fileName}
                                  fileUrl={f.fileUrl}
                                  fileSize={f.fileSize}
                                  fileType={f.fileType}
                                  openUrl={f.openUrl}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                        <p className="text-[8px] sm:text-[10px] text-drab-muted/60 mt-1">
                          {new Date(msg.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  ))}

                  {loading && (
                    <div className="flex gap-2 sm:gap-3">
                      <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-celtic flex items-center justify-center overflow-hidden">
                        <img src="/logo.svg" alt="AIPCO" className="w-4 h-4 sm:w-5 sm:h-5 object-contain" />
                      </div>
                      <div className="bg-white border-2 border-tea/60 rounded-xl sm:rounded-2xl rounded-tl-sm px-3 sm:px-4 py-2 sm:py-3">
                        <div className="flex gap-1 sm:gap-1.5">
                          <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-celtic/50 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                          <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-celtic/50 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                          <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-celtic/50 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Chat Input */}
              <div className="px-3 sm:px-4 pb-3 sm:pb-4 pt-2">
                <form onSubmit={handleSubmit} className="max-w-xs sm:max-w-md md:max-w-lg lg:max-w-2xl mx-auto">
                  <div className="flex items-center bg-white border-2 border-celtic/30 rounded-full pl-1 pr-1 py-1 hover:border-celtic focus-within:border-celtic focus-within:shadow-[0_0_0_3px_rgba(54,76,132,0.15)] transition-all">
                    <label htmlFor="file-c" className="cursor-pointer mr-2 sm:mr-3 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-celtic hover:bg-celtic-dark text-white flex items-center justify-center flex-shrink-0 transition">
                      <svg className="w-4 h-4 sm:w-5 sm:h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg>
                      <input id="file-c" type="file" accept={acceptTypes} onChange={handleFileChange} className="hidden" />
                    </label>
                    <div className="flex-1 flex flex-col">
                      {attachedFile && (
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <span className="text-[10px] sm:text-xs bg-tea/30 text-drab px-2 py-0.5 rounded-lg truncate max-w-[200px]">📎 {attachedFile.name}</span>
                          <button type="button" onClick={() => setAttachedFile(null)} className="text-drab-muted hover:text-red-500 text-xs">✕</button>
                        </div>
                      )}
                      <input
                        type="text" value={input} onChange={(e) => setInput(e.target.value)}
                        placeholder="Ask whatever you want..."
                        className="bg-transparent outline-none text-drab placeholder:text-drab-muted/50 text-xs sm:text-sm w-full"
                      />
                    </div>
                    <button type="submit" disabled={(!input.trim() && !attachedFile) || loading}
                      className="w-14 h-8 sm:w-16 sm:h-9 rounded-full bg-celtic text-white flex items-center justify-center hover:bg-celtic-dark disabled:opacity-30 disabled:cursor-not-allowed transition ml-2">
                      <svg className="w-6 h-4 sm:w-7 sm:h-4" viewBox="0 0 32 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h28M20 5l10 7-10 7"/></svg>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
