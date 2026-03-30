'use client';

interface FileAttachmentProps {
  fileName: string;
  fileUrl: string;
  fileSize?: string;
  fileType?: string;
  openUrl?: string;
}

const FILE_CONFIG: Record<string, { icon: string; color: string; bg: string; border: string }> = {
  xlsx: { icon: '📊', color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-300' },
  xls:  { icon: '📊', color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-300' },
  csv:  { icon: '📊', color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-300' },
  pdf:  { icon: '📕', color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-300' },
  docx: { icon: '📄', color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-300' },
  doc:  { icon: '📄', color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-300' },
  pptx: { icon: '📑', color: 'text-orange-600', bg: 'bg-orange-50', border: 'border-orange-300' },
  ppt:  { icon: '📑', color: 'text-orange-600', bg: 'bg-orange-50', border: 'border-orange-300' },
  file: { icon: '📎', color: 'text-drab', bg: 'bg-tea/20', border: 'border-tea' },
};

export default function FileAttachment({ fileName, fileUrl, fileSize, fileType, openUrl }: FileAttachmentProps) {
  const ext = fileType || fileName.split('.').pop()?.toLowerCase() || 'file';
  const config = FILE_CONFIG[ext] || FILE_CONFIG.file;
  const hasOpenUrl = openUrl && openUrl !== fileUrl;

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    const a = document.createElement('a');
    a.href = fileUrl;
    a.download = fileName;
    if (!fileUrl.startsWith('blob:')) a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    window.open(openUrl || fileUrl, '_blank', 'noopener');
  };

  return (
    <div className={`flex items-center gap-3 w-full mt-2 px-3 py-2.5 rounded-xl border-2 ${config.bg} ${config.border} transition-all text-left`}>
      <div className={`w-10 h-10 rounded-lg ${config.bg} border ${config.border} flex items-center justify-center text-xl flex-shrink-0`}>
        {config.icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs sm:text-sm font-semibold text-drab truncate">{fileName}</p>
        <div className="flex items-center gap-2 mt-0.5">
          {fileSize && <span className="text-[10px] text-drab-muted">{fileSize}</span>}
          <span className={`text-[10px] font-bold uppercase ${config.color}`}>{ext}</span>
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        {hasOpenUrl && (
          <button
            onClick={handleOpen}
            title="Buka di browser"
            className={`w-8 h-8 rounded-lg flex items-center justify-center ${config.bg} border ${config.border} opacity-60 hover:opacity-100 hover:scale-110 transition-all`}
          >
            <svg className={`w-4 h-4 ${config.color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3" />
            </svg>
          </button>
        )}
        <button
          onClick={handleDownload}
          title="Download file"
          className={`w-8 h-8 rounded-lg flex items-center justify-center ${config.bg} border ${config.border} opacity-60 hover:opacity-100 hover:scale-110 transition-all`}
        >
          <svg className={`w-4 h-4 ${config.color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
          </svg>
        </button>
      </div>
    </div>
  );
}
