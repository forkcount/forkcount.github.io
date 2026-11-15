import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, X, ScanLine, AlertCircle, ArrowRight, Loader2, Check } from 'lucide-react';
import { lookupBarcodeProduct, BarcodeProduct } from '../services/barcodeService.js';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (foodQuery: string, product?: BarcodeProduct, grams?: number, confirmDirectLog?: boolean) => void;
}

const SCANNER_REGION_ID = 'forkcount-html5-qrcode-region';

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onDetected
}) => {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanHandledRef = useRef<boolean>(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [notFoundBarcode, setNotFoundBarcode] = useState<string | null>(null);
  const [scannedProduct, setScannedProduct] = useState<BarcodeProduct | null>(null);
  const [gramsInput, setGramsInput] = useState<string>('100');
  const [isConfirming, setIsConfirming] = useState<boolean>(false);

  const stopScannerSafely = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // ignore stop errors on unmount
    }
    try {
      instance.clear();
    } catch {
      // ignore clear errors
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    scanHandledRef.current = false;
    setNotFoundBarcode(null);
    setScannedProduct(null);
    setGramsInput('100');
    setIsLookingUp(false);
    setIsConfirming(false);
    setCameraError(null);

    const startHtml5Scanner = async () => {
      // Give DOM container a frame to mount
      await new Promise((resolve) => setTimeout(resolve, 60));
      if (cancelled) return;
      const el = document.getElementById(SCANNER_REGION_ID);
      if (!el) return;

      try {
        const html5QrCode = new Html5Qrcode(SCANNER_REGION_ID);
        scannerRef.current = html5QrCode;
        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 240, height: 130 }
          },
          (decodedText) => {
            if (scanHandledRef.current || cancelled) return;
            const digits = decodedText.trim().replace(/[^0-9]/g, '');
            if (digits.length >= 6) {
              scanHandledRef.current = true;
              void stopScannerSafely().then(() => {
                void handleBarcodeFound(digits);
              });
            }
          },
          () => {
            // frame scan miss — normal while aiming camera
          }
        );
      } catch (err) {
        console.error('Barcode camera start failed:', err);
        if (!cancelled) {
          setCameraError('Camera access unavailable on this device. Enter a barcode number below.');
        }
      }
    };

    void startHtml5Scanner();

    return () => {
      cancelled = true;
      void stopScannerSafely();
    };
  }, [isOpen]);

  const handleClose = async () => {
    await stopScannerSafely();
    setNotFoundBarcode(null);
    setScannedProduct(null);
    setIsLookingUp(false);
    onClose();
  };

  const handleBarcodeFound = async (code: string) => {
    const cleanCode = code.trim().replace(/[^0-9]/g, '');
    if (!cleanCode) return;

    setIsLookingUp(true);
    setNotFoundBarcode(null);
    setScannedProduct(null);

    const product = await lookupBarcodeProduct(cleanCode);
    setIsLookingUp(false);

    if (product) {
      setScannedProduct(product);
      setGramsInput('100');
    } else {
      setNotFoundBarcode(cleanCode);
      scanHandledRef.current = false;
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || isLookingUp) return;
    void handleBarcodeFound(manualCode.trim());
  };

  const handleConfirmProduct = async () => {
    if (!scannedProduct || isConfirming) return;
    const chosenGrams = Math.max(1, Math.round(parseFloat(gramsInput) || 100));
    setIsConfirming(true);
    await stopScannerSafely();
    onDetected(scannedProduct.name, scannedProduct, chosenGrams, true);
    setIsConfirming(false);
    onClose();
  };

  if (!isOpen) return null;

  const parsedGrams = Math.max(0, parseFloat(gramsInput) || 0);
  const factor = parsedGrams / 100;
  const scaledKcal = scannedProduct ? Math.round(scannedProduct.caloriesPer100g * factor) : 0;
  const scaledProtein = scannedProduct ? Math.round(scannedProduct.proteinPer100g * factor * 10) / 10 : 0;
  const scaledCarbs = scannedProduct ? Math.round(scannedProduct.carbsPer100g * factor * 10) / 10 : 0;
  const scaledFat = scannedProduct ? Math.round(scannedProduct.fatPer100g * factor * 10) / 10 : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-sm w-full p-5 shadow-2xl relative flex flex-col space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-teal-400" />
            <span className="text-sm font-semibold text-zinc-100">Scan Barcode</span>
          </div>
          <button
            type="button"
            onClick={() => void handleClose()}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100"
            aria-label="Close scanner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scanned Product Result Card */}
        {scannedProduct ? (
          <div className="bg-zinc-950 border border-teal-500/40 rounded-xl p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-zinc-100 leading-snug">
                  {scannedProduct.name}
                </h4>
                {scannedProduct.brand && (
                  <span className="text-[11px] text-zinc-400 block mt-0.5">
                    {scannedProduct.brand}
                  </span>
                )}
              </div>
              <span className="text-xs font-mono font-bold text-teal-400 shrink-0">
                {scannedProduct.caloriesPer100g} kcal / 100g
              </span>
            </div>

            {/* Per 100g Macros */}
            <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg px-3 py-2 text-[11px] font-mono text-zinc-300 flex items-center justify-between">
              <span className="text-zinc-400">Per 100g:</span>
              <span>
                {scannedProduct.proteinPer100g}g P · {scannedProduct.carbsPer100g}g C · {scannedProduct.fatPer100g}g F
              </span>
            </div>

            {/* Editable Grams Input (default 100g) */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <label htmlFor="barcode-grams-input" className="text-xs font-semibold text-zinc-200">
                Portion (grams)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="barcode-grams-input"
                  type="number"
                  min="1"
                  max="5000"
                  step="any"
                  value={gramsInput}
                  onChange={(e) => setGramsInput(e.target.value)}
                  className="w-24 bg-zinc-900 border border-teal-500 rounded-lg px-2.5 py-1.5 text-right text-xs font-mono text-zinc-100 focus:outline-none"
                />
                <span className="text-xs font-mono text-zinc-400">g</span>
              </div>
            </div>

            {/* Scaled Portion Summary */}
            <div className="text-[11px] font-mono text-teal-300 bg-teal-950/40 border border-teal-500/30 rounded-lg px-3 py-2 flex items-center justify-between">
              <span>Logging ({Math.round(parsedGrams || 0)}g):</span>
              <strong>
                {scaledKcal} kcal · {scaledProtein}g P · {scaledCarbs}g C · {scaledFat}g F
              </strong>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setScannedProduct(null);
                  setManualCode('');
                }}
                className="px-3 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold rounded-xl text-xs transition-colors"
              >
                Scan another
              </button>
              <button
                type="button"
                disabled={isConfirming || parsedGrams <= 0}
                onClick={() => void handleConfirmProduct()}
                className="flex-1 py-2.5 bg-teal-500 hover:bg-teal-400 disabled:opacity-40 text-zinc-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Check className="w-4 h-4" />
                <span>Confirm &amp; Log</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Camera Viewfinder */}
            <div className="relative bg-zinc-950 rounded-xl overflow-hidden min-h-[180px] border border-zinc-800 flex items-center justify-center">
              {isLookingUp ? (
                <div className="p-4 text-center text-xs text-teal-400 flex flex-col items-center gap-2">
                  <Loader2 className="w-7 h-7 animate-spin text-teal-400" />
                  <span>Looking up product in Open Food Facts...</span>
                </div>
              ) : cameraError ? (
                <div className="p-4 text-center text-xs text-zinc-400 flex flex-col items-center gap-2">
                  <AlertCircle className="w-6 h-6 text-zinc-500" />
                  <span>{cameraError}</span>
                </div>
              ) : (
                <div id={SCANNER_REGION_ID} className="w-full h-full min-h-[180px]" />
              )}
            </div>

            {/* Not Found Error Alert (exact required message) */}
            {notFoundBarcode && (
              <div
                role="alert"
                className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-left space-y-1"
              >
                <div className="flex items-center gap-1.5 text-amber-300 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>Product not found. Try searching by name.</span>
                </div>
                <p className="text-[11px] text-zinc-400 font-mono">
                  Barcode: <span className="text-zinc-200">{notFoundBarcode}</span>
                </p>
              </div>
            )}

            {/* Manual Barcode Input */}
            <form onSubmit={handleManualSubmit} className="space-y-2">
              <div className="relative">
                <ScanLine className="w-4 h-4 text-zinc-500 absolute left-3 top-3" />
                <input
                  type="text"
                  inputMode="numeric"
                  value={manualCode}
                  onChange={(e) => {
                    setManualCode(e.target.value);
                    if (notFoundBarcode) setNotFoundBarcode(null);
                  }}
                  placeholder="Or enter barcode number (e.g. 3017620422003)..."
                  aria-label="Enter barcode number"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-20 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-teal-500"
                />
                <button
                  type="submit"
                  disabled={isLookingUp || !manualCode.trim()}
                  className="absolute right-1.5 top-1.5 px-3 py-1.5 bg-teal-500 hover:bg-teal-400 disabled:opacity-40 text-zinc-950 font-semibold text-xs rounded-lg flex items-center gap-1 transition-colors"
                >
                  {isLookingUp ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <span>Lookup</span>
                      <ArrowRight className="w-3 h-3" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
