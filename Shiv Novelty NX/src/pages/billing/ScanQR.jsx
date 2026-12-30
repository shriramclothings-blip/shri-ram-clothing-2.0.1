import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import { Camera, X, AlertCircle, Upload } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ScanQR() {
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState(null);
  const [stream, setStream] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const scanningRef = useRef(false);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const barcodeDetectorRef = useRef(null);
  const navigate = useNavigate();

  const stopScanning = () => {
    scanningRef.current = false;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setStream(null);
    setScanning(false);
  };

  const handleQRCodeDetected = (rawData) => {
    const text = String(rawData || '').trim();
    if (!text) return;
    stopScanning();
    toast.success('QR Code detected!');

    try {
      const url = new URL(text);
      const parts = url.pathname.split('/').filter(Boolean);
      const invIdx = parts.indexOf('invoice');
      if (invIdx >= 0 && parts[invIdx + 1]) {
        navigate(`/my-billing/invoice/${encodeURIComponent(parts[invIdx + 1])}`);
        return;
      }
      const qParam = url.searchParams.get('q');
      if (qParam) {
        navigate(`/my-billing/lookup?q=${encodeURIComponent(qParam)}`);
        return;
      }
      const last = parts[parts.length - 1];
      if (last && last.length >= 20) {
        navigate(`/my-billing/invoice/${encodeURIComponent(last)}`);
        return;
      }
    } catch {
      // Not a URL — resolve as raw token or invoice/bill/order number
    }

    if (/^[a-f0-9]{24,}$/i.test(text)) {
      navigate(`/my-billing/invoice/${encodeURIComponent(text)}`);
    } else {
      navigate(`/my-billing/lookup?q=${encodeURIComponent(text)}`);
    }
  };

  const scanFrame = async () => {
    if (!scanningRef.current || !videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d', { willReadFrequently: true });

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);

      try {
        if (barcodeDetectorRef.current) {
          const detected = await barcodeDetectorRef.current.detect(canvas);
          if (detected?.length && detected[0].rawValue) {
            handleQRCodeDetected(detected[0].rawValue);
            return;
          }
        }
      } catch {}

      try {
        const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' });
        if (code?.data) {
          handleQRCodeDetected(code.data);
          return;
        }
      } catch (err) {
        console.error('QR decode error:', err);
      }
    }

    if (scanningRef.current) {
      rafRef.current = requestAnimationFrame(scanFrame);
    }
  };

  const startScanning = async () => {
    try {
      setError(null);
      if ('BarcodeDetector' in window && !barcodeDetectorRef.current) {
        try {
          barcodeDetectorRef.current = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch {}
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });

      streamRef.current = mediaStream;
      setStream(mediaStream);
      scanningRef.current = true;
      setScanning(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          videoRef.current.play().catch(() => {});
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      }, 60);
    } catch (err) {
      console.error('Camera access error:', err);
      setError('Unable to access camera. You can upload a QR screenshot/photo below or enter your invoice number manually.');
      scanningRef.current = false;
      setScanning(false);
    }
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (ev) => {
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' });
        if (code?.data) {
          handleQRCodeDetected(code.data);
        } else {
          setError('No valid QR code found in the selected image. Try a sharper image or enter the invoice number.');
          toast.error('QR code not detected in image');
        }
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleManualEntry = () => {
    stopScanning();
    navigate('/my-billing');
  };

  useEffect(() => {
    return () => {
      scanningRef.current = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return (
    <div style={{ 
      minHeight: '100vh', 
      background: '#1a1a18',
      display: 'flex',
      flexDirection: 'column'
    }}>
      {/* Header */}
      <div style={{ 
        padding: '20px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: '1px solid rgba(250, 249, 247, 0.1)'
      }}>
        <h1 style={{ 
          fontSize: 20, 
          fontWeight: 600, 
          color: '#faf9f7',
          letterSpacing: '0.02em'
        }}>
          Scan QR Code
        </h1>
        <button
          onClick={() => navigate('/my-billing')}
          style={{
            background: 'none',
            border: 'none',
            color: '#faf9f7',
            cursor: 'pointer',
            padding: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 8,
            transition: 'all 0.2s'
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(250, 249, 247, 0.1)'}
          onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
        >
          <X size={24} />
        </button>
      </div>

      {/* Scanner Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        {!scanning ? (
          // Initial state
          <div style={{ 
            flex: 1, 
            display: 'flex', 
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            textAlign: 'center'
          }}>
            <div style={{
              width: 120,
              height: 120,
              background: 'rgba(201, 169, 110, 0.1)',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 32,
              border: '2px solid rgba(201, 169, 110, 0.3)'
            }}>
              <Camera size={56} style={{ color: '#c9a96e' }} />
            </div>

            <h2 style={{ 
              fontSize: 24, 
              fontWeight: 600, 
              color: '#faf9f7',
              marginBottom: 12
            }}>
              Scan Your Invoice QR Code
            </h2>

            <p style={{ 
              fontSize: 15, 
              color: 'rgba(250, 249, 247, 0.7)',
              maxWidth: 400,
              marginBottom: 32,
              lineHeight: 1.6
            }}>
              Position the QR code from your receipt within the frame to view your digital invoice instantly
            </p>

            {error && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: 8,
                padding: '12px 16px',
                marginBottom: 24,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                maxWidth: 400
              }}>
                <AlertCircle size={20} style={{ color: '#ef4444', flexShrink: 0 }} />
                <span style={{ fontSize: 14, color: '#ef4444' }}>{error}</span>
              </div>
            )}

            <button
              onClick={startScanning}
              style={{
                padding: '16px 32px',
                background: '#c9a96e',
                color: '#1a1a18',
                border: 'none',
                borderRadius: 8,
                fontSize: 16,
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.2s',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                letterSpacing: '0.02em'
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = '#b8976a'}
              onMouseLeave={(e) => e.currentTarget.style.background = '#c9a96e'}
            >
              <Camera size={20} />
              Start Camera
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                marginTop: 12,
                padding: '12px 24px',
                background: 'rgba(201, 169, 110, 0.14)',
                color: '#faf9f7',
                border: '1px solid rgba(201, 169, 110, 0.35)',
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                transition: 'all 0.2s'
              }}
            >
              <Upload size={16} />
              Upload QR Image / Screenshot
            </button>

            <button
              onClick={handleManualEntry}
              style={{
                marginTop: 16,
                padding: '12px 24px',
                background: 'transparent',
                color: 'rgba(250, 249, 247, 0.7)',
                border: '1px solid rgba(250, 249, 247, 0.2)',
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(250, 249, 247, 0.05)';
                e.currentTarget.style.color = '#faf9f7';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
                e.currentTarget.style.color = 'rgba(250, 249, 247, 0.7)';
              }}
            >
              Enter Invoice Number Instead
            </button>
          </div>
        ) : (
          // Camera view
          <div style={{ flex: 1, position: 'relative', background: '#000' }}>
            <video
              ref={videoRef}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover'
              }}
              playsInline
              muted
            />

            {/* Scanner overlay */}
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: '280px',
              height: '280px',
              border: '3px solid #c9a96e',
              borderRadius: 16,
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.5)',
              animation: 'pulse 2s infinite'
            }}>
              {/* Corner decorations */}
              <div style={{
                position: 'absolute',
                top: -3,
                left: -3,
                width: 40,
                height: 40,
                borderTop: '5px solid #c9a96e',
                borderLeft: '5px solid #c9a96e',
                borderRadius: '16px 0 0 0'
              }} />
              <div style={{
                position: 'absolute',
                top: -3,
                right: -3,
                width: 40,
                height: 40,
                borderTop: '5px solid #c9a96e',
                borderRight: '5px solid #c9a96e',
                borderRadius: '0 16px 0 0'
              }} />
              <div style={{
                position: 'absolute',
                bottom: -3,
                left: -3,
                width: 40,
                height: 40,
                borderBottom: '5px solid #c9a96e',
                borderLeft: '5px solid #c9a96e',
                borderRadius: '0 0 0 16px'
              }} />
              <div style={{
                position: 'absolute',
                bottom: -3,
                right: -3,
                width: 40,
                height: 40,
                borderBottom: '5px solid #c9a96e',
                borderRight: '5px solid #c9a96e',
                borderRadius: '0 0 16px 0'
              }} />
            </div>

            {/* Instructions */}
            <div style={{
              position: 'absolute',
              bottom: 40,
              left: 24,
              right: 24,
              textAlign: 'center'
            }}>
              <div style={{
                background: 'rgba(26, 26, 24, 0.9)',
                backdropFilter: 'blur(10px)',
                padding: '16px 24px',
                borderRadius: 12,
                border: '1px solid rgba(250, 249, 247, 0.1)'
              }}>
                <p style={{ 
                  fontSize: 14, 
                  color: '#faf9f7',
                  marginBottom: 16,
                  fontWeight: 500
                }}>
                  Position the QR code within the frame
                </p>

                <button
                  onClick={stopScanning}
                  style={{
                    padding: '10px 20px',
                    background: 'rgba(239, 68, 68, 0.2)',
                    color: '#ef4444',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    borderRadius: 8,
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.3)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.2)'}
                >
                  Stop Scanner
                </button>
              </div>
            </div>

            {/* Hidden canvas for QR processing */}
            <canvas ref={canvasRef} style={{ display: 'none' }} />
          </div>
        )}
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.7; }
        }
      `}</style>
    </div>
  );
}
