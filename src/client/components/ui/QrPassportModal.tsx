import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, X } from 'lucide-react';

interface QrPassportModalProps {
  open: boolean;
  onClose: () => void;
  assetName: string;
  assetCode: string;
  qrToken: string;
  buildingName: string;
  room: string;
  onOpenPassport?: (qrToken: string) => void;
}

export function QrPassportModal({
  open,
  onClose,
  assetName,
  assetCode,
  qrToken,
  buildingName,
  room,
  onOpenPassport,
}: QrPassportModalProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const scanUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/scan/${qrToken}`
      : `/scan/${qrToken}`;

  useEffect(() => {
    if (!open) return;
    QRCode.toDataURL(scanUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then(setDataUrl)
      .catch(() => setDataUrl(''));
  }, [open, scanUrl]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 sm:p-6 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-slate-500">{assetCode}</p>
            <h3 id="qr-modal-title" className="text-lg font-semibold text-slate-900">
              {assetName}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {buildingName} · {room}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR Passport modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center rounded-lg border border-slate-200 bg-slate-50 p-5">
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={`QR Code for ${assetName}`}
              className="w-52 h-52 rounded bg-white p-2 border border-slate-200"
            />
          ) : (
            <div className="w-52 h-52 bg-slate-200 animate-pulse rounded" />
          )}
          <p className="mt-3 text-xs font-mono text-slate-600 text-center break-all">
            {scanUrl}
          </p>
          <p className="mt-1 text-xs text-slate-500 text-center">
            Scan with any phone camera to view history or report in under 10s.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {onOpenPassport && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPassport(qrToken);
              }}
              className="flex-1 min-h-[44px] rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 whitespace-nowrap"
            >
              Simulate Scan
            </button>
          )}
          {dataUrl && (
            <a
              href={dataUrl}
              download={`${assetCode}-qr.png`}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Download PNG</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Print</span>
          </button>
        </div>
      </div>
    </div>
  );
}
