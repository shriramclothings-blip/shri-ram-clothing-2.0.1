import { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { 
  FileText, Download, Share2, CheckCircle, AlertCircle, 
  ArrowLeft, Printer, Shield, Calendar, CreditCard,
  MapPin, Phone, Building, User, RotateCcw
} from 'lucide-react';
import toast from 'react-hot-toast';
import axios from 'axios';
import { getApiUrl } from '../../config/apiConfig';

const API_URL = getApiUrl();

export default function DigitalInvoice() {
  const { token } = useParams();
  const [searchParams] = useSearchParams();
  const queryCode = searchParams.get('q') || '';
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(null);

  useEffect(() => {
    if (token || queryCode) {
      fetchInvoice();
    } else {
      setError('No invoice token or bill number provided.');
      setLoading(false);
    }
  }, [token, queryCode]);

  const fetchInvoice = async () => {
    try {
      setLoading(true);
      setError(null);
      setVerified(null);

      const response = token
        ? await axios.get(`${API_URL}/invoices/public/${encodeURIComponent(token)}`)
        : await axios.get(`${API_URL}/invoices/public/lookup`, { params: { q: queryCode } });
      setInvoice(response.data.invoice);
    } catch (err) {
      console.error('Failed to fetch invoice:', err);
      setError(err.response?.data?.message || 'Failed to load invoice. Please check the link or bill number and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    try {
      setVerifying(true);
      const response = await axios.post(`${API_URL}/invoices/verify`, {
        token: invoice?.invoice_token || token || undefined,
        query: invoice?.invoice_number || invoice?.bill_no || queryCode || undefined,
      });
      setVerified(response.data);
      
      if (response.data.valid) {
        toast.success('Invoice verified successfully!');
      } else {
        toast.error('Invoice verification failed');
      }
    } catch (err) {
      toast.error('Verification failed. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const downloadKey = invoice?.invoice_token || token || invoice?.invoice_number || invoice?.bill_no || queryCode;

  const handleDownload = async (isRedownload = false) => {
    try {
      toast.success(isRedownload ? 'Re-downloading invoice PDF...' : 'Downloading invoice PDF...');
      const res = await axios.get(`${API_URL}/invoices/public/${encodeURIComponent(downloadKey)}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `Invoice_${invoice?.invoice_number || invoice?.bill_no || downloadKey}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      window.open(`${API_URL}/invoices/public/${encodeURIComponent(downloadKey)}/download`, '_blank');
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Invoice ${invoice?.bill_no}`,
          text: `View my invoice from ${invoice?.business_name}`,
          url: window.location.href
        });
      } catch (err) {
        if (err.name !== 'AbortError') {
          copyToClipboard();
        }
      }
    } else {
      copyToClipboard();
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(window.location.href);
    toast.success('Link copied to clipboard!');
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div style={{ 
        minHeight: '100vh', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center',
        background: '#faf9f7'
      }}>
        <div style={{ textAlign: 'center' }}>
          <div className="spinner" style={{ 
            width: 48, 
            height: 48, 
            margin: '0 auto 24px',
            borderColor: 'rgba(201, 169, 110, 0.2)',
            borderTopColor: '#c9a96e'
          }} />
          <p style={{ fontSize: 16, color: '#6b6b68' }}>Loading your invoice...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ 
        minHeight: '100vh', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center',
        background: '#faf9f7',
        padding: 24
      }}>
        <div style={{ 
          maxWidth: 500, 
          textAlign: 'center',
          background: '#fff',
          padding: 48,
          borderRadius: 16,
          boxShadow: '0 4px 24px rgba(0,0,0,0.06)'
        }}>
          <AlertCircle size={64} style={{ color: '#ef4444', marginBottom: 24 }} />
          <h2 style={{ fontSize: 24, fontWeight: 600, color: '#1a1a18', marginBottom: 16 }}>
            Invoice Not Found
          </h2>
          <p style={{ fontSize: 15, color: '#6b6b68', marginBottom: 32, lineHeight: 1.6 }}>
            {error}
          </p>
          <button
            onClick={() => navigate('/my-billing')}
            style={{
              padding: '14px 28px',
              background: '#c9a96e',
              color: '#1a1a18',
              border: 'none',
              borderRadius: 8,
              fontSize: 15,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <ArrowLeft size={18} />
            Back to Billing Portal
          </button>
        </div>
      </div>
    );
  }

  if (!invoice) return null;

  const paymentStatusColors = {
    paid: { bg: '#dcfce7', text: '#166534', label: 'PAID' },
    pending: { bg: '#fef9c3', text: '#854d0e', label: 'PENDING' },
    failed: { bg: '#fee2e2', text: '#991b1b', label: 'FAILED' }
  };

  const statusConfig = paymentStatusColors[invoice.payment_status] || paymentStatusColors.pending;

  return (
    <div style={{ minHeight: '100vh', background: '#f5f4f0' }} className="invoice-container">
      {/* Navigation Bar */}
      <div style={{ 
        background: '#fff', 
        borderBottom: '1px solid #e6e0d8',
        padding: '16px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 16
      }} className="no-print">
        <button
          onClick={() => navigate('/my-billing')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 16px',
            background: 'transparent',
            border: '1px solid #e6e0d8',
            borderRadius: 8,
            fontSize: 14,
            fontWeight: 600,
            color: '#3d3d3a',
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = '#faf9f7'}
          onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
        >
          <ArrowLeft size={18} />
          Back
        </button>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button
            onClick={handleVerify}
            disabled={verifying}
            style={{
              padding: '10px 16px',
              background: verified?.valid ? '#dcfce7' : 'transparent',
              border: `1px solid ${verified?.valid ? '#166534' : '#e6e0d8'}`,
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              color: verified?.valid ? '#166534' : '#3d3d3a',
              cursor: verifying ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              transition: 'all 0.2s'
            }}
          >
            <Shield size={18} />
            {verifying ? 'Verifying...' : verified ? 'Verified' : 'Verify'}
          </button>

          <button
            onClick={() => handleDownload(false)}
            style={{
              padding: '10px 16px',
              background: '#1e1b18',
              border: '1px solid #1e1b18',
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              color: '#faf9f7',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <Download size={18} />
            Download PDF
          </button>

          <button
            onClick={() => handleDownload(true)}
            style={{
              padding: '10px 16px',
              background: 'transparent',
              border: '1px solid #e6e0d8',
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              color: '#3d3d3a',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <RotateCcw size={16} />
            Re-download Bill
          </button>

          <button
            onClick={handlePrint}
            style={{
              padding: '10px 16px',
              background: 'transparent',
              border: '1px solid #e6e0d8',
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              color: '#3d3d3a',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <Printer size={18} />
            Print
          </button>

          <button
            onClick={handleShare}
            style={{
              padding: '10px 16px',
              background: '#c9a96e',
              border: 'none',
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              color: '#1a1a18',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <Share2 size={18} />
            Share
          </button>
        </div>
      </div>

      {/* Invoice Content */}
      <div style={{ maxWidth: 900, margin: '40px auto', padding: '0 24px 40px' }}>
        <div style={{ 
          background: '#fff', 
          borderRadius: 16, 
          overflow: 'hidden',
          boxShadow: '0 4px 24px rgba(0,0,0,0.06)',
          border: '1px solid #e6e0d8'
        }}>
          {/* Invoice Header */}
          <div style={{ 
            background: 'linear-gradient(135deg, #1a1a18 0%, #2d2d28 100%)', 
            padding: '40px 32px',
            textAlign: 'center'
          }}>
            <div style={{ 
              fontFamily: "'Cormorant Garamond', Georgia, serif",
              fontSize: 36,
              fontWeight: 700,
              letterSpacing: '0.3em',
              color: '#faf9f7',
              marginBottom: 8
            }}>
              {invoice.business_name || 'Shri Ram Clothings'}
            </div>
            <div style={{ fontSize: 13, color: '#c9a96e', letterSpacing: '0.15em', textTransform: 'uppercase' }}>
              Digital Invoice
            </div>
          </div>

          {/* Invoice Info Grid */}
          <div style={{ padding: 32 }}>
            {/* Status & Channel Badges */}
            <div style={{ textAlign: 'center', marginBottom: 28, display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 20px',
                background: statusConfig.bg,
                color: statusConfig.text,
                borderRadius: 24,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.08em'
              }}>
                <CheckCircle size={16} />
                {statusConfig.label}
              </span>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '8px 18px',
                background: invoice.sales_channel === 'POS' ? '#ede9fe' : '#e0f2fe',
                color: invoice.sales_channel === 'POS' ? '#5b21b6' : '#075985',
                borderRadius: 24,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.06em'
              }}>
                {invoice.sales_channel === 'POS' ? 'IN-STORE POS BILL' : 'ONLINE WEBSITE ORDER'}
              </span>
            </div>

            {/* Key Details */}
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 20,
              marginBottom: 28,
              padding: 24,
              background: '#faf9f7',
              borderRadius: 12
            }}>
              <InfoItem
                icon={<FileText size={20} style={{ color: '#c9a96e' }} />}
                label="Invoice Number"
                value={invoice.invoice_number || invoice.bill_no}
              />
              {invoice.order_id && (
                <InfoItem
                  icon={<FileText size={20} style={{ color: '#c9a96e' }} />}
                  label={invoice.sales_channel === 'POS' ? 'Order / Bill Ref' : 'Order ID'}
                  value={`#${invoice.order_id}${invoice.bill_no && invoice.bill_no !== invoice.invoice_number ? ` · ${invoice.bill_no}` : ''}`}
                />
              )}
              <InfoItem
                icon={<Calendar size={20} style={{ color: '#c9a96e' }} />}
                label="Date & Time"
                value={new Date(invoice.date || invoice.created_at).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              />
              <InfoItem
                icon={<CreditCard size={20} style={{ color: '#c9a96e' }} />}
                label="Payment Method"
                value={`${(invoice.payment_method || 'Online').replace('_', ' ').toUpperCase()}${invoice.payment_reference ? ` (${invoice.payment_reference})` : ''}`}
              />
            </div>

            {/* Customer & Billing Counter / Store Details */}
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: 24,
              marginBottom: 28,
              padding: 24,
              background: '#f5f4f0',
              borderRadius: 12
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, color: '#6b6b68', fontSize: 12, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  <User size={16} />
                  Bill To (Customer)
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#1a1a18' }}>{invoice.customer_name || 'Customer'}</div>
                {invoice.customer_phone && (
                  <div style={{ marginTop: 6, fontSize: 13.5, color: '#3d3d3a', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Phone size={13} style={{ color: '#9b9b97' }} />
                    {invoice.customer_phone}
                  </div>
                )}
                {invoice.customer_email && <div style={{ marginTop: 4, fontSize: 13, color: '#6b6b68' }}>{invoice.customer_email}</div>}
                {invoice.sales_channel !== 'POS' && invoice.address?.line1 && (
                  <div style={{ marginTop: 6, fontSize: 13, color: '#5a5750', lineHeight: 1.5 }}>
                    {[invoice.address.line1, invoice.address.landmark, invoice.address.city, invoice.address.state ? `${invoice.address.state} - ${invoice.address.pincode || ''}` : invoice.address.pincode].filter(Boolean).join(', ')}
                  </div>
                )}
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, color: '#6b6b68', fontSize: 12, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  {invoice.sales_channel === 'POS' ? <MapPin size={16} /> : <Building size={16} />}
                  {invoice.sales_channel === 'POS' ? 'Billing Counter & Store' : 'Issued By'}
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#1a1a18' }}>{invoice.store_name || invoice.business_name || 'Shri Ram Clothings'}</div>
                {invoice.counter_name && (
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#8f6e33', marginTop: 4 }}>Counter: {invoice.counter_name}</div>
                )}
                <div style={{ fontSize: 13.5, color: '#3d3d3a', lineHeight: 1.5, marginTop: 4 }}>
                  {invoice.billing_counter_address || invoice.store_address || invoice.business_address}
                </div>
                {(invoice.store_phone || invoice.business_phone) && (
                  <div style={{ marginTop: 6, fontSize: 13, color: '#5a5750', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Phone size={13} style={{ color: '#9b9b97' }} />
                    {invoice.store_phone || invoice.business_phone}
                  </div>
                )}
              </div>
            </div>

            {/* Items Table */}
            <div style={{ marginBottom: 32, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#1a1a18' }}>
                    <th style={tableHeaderStyle}>Item</th>
                    <th style={{ ...tableHeaderStyle, textAlign: 'center' }}>Qty</th>
                    <th style={{ ...tableHeaderStyle, textAlign: 'right' }}>Price</th>
                    <th style={{ ...tableHeaderStyle, textAlign: 'right' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items && invoice.items.map((item, idx) => {
                    const qty = Number(item.quantity ?? item.qty ?? 1);
                    const uPrice = Number(item.unit_price ?? item.price ?? 0);
                    const rowTot = Number(item.line_total ?? (uPrice * qty));
                    return (
                    <tr key={idx} style={{ borderBottom: '1px solid #f0ede8' }}>
                      <td style={tableCellStyle}>
                        <div style={{ fontWeight: 600, color: '#1a1a18', marginBottom: 4 }}>
                          {item.title}
                        </div>
                        {(item.size || item.sku) && (
                          <div style={{ fontSize: 12, color: '#9b9b97' }}>
                            {item.size ? `Size: ${item.size}` : ''}{item.size && item.sku ? ' | ' : ''}{item.sku ? `SKU: ${item.sku}` : ''}
                          </div>
                        )}
                      </td>
                      <td style={{ ...tableCellStyle, textAlign: 'center' }}>
                        {qty}
                      </td>
                      <td style={{ ...tableCellStyle, textAlign: 'right' }}>
                        ₹{uPrice.toFixed(2)}
                      </td>
                      <td style={{ ...tableCellStyle, textAlign: 'right', fontWeight: 600 }}>
                        ₹{rowTot.toFixed(2)}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div style={{ 
              maxWidth: 400, 
              marginLeft: 'auto',
              padding: 24,
              background: '#faf9f7',
              borderRadius: 12
            }}>
              <TotalRow label="Subtotal" value={`₹${Number(invoice.subtotal ?? invoice.total ?? 0).toFixed(2)}`} />
              {Number(invoice.discount_amount || invoice.discount || 0) > 0 && (
                <TotalRow label="Discount" value={`- ₹${Number(invoice.discount_amount || invoice.discount).toFixed(2)}`} color="#ef4444" />
              )}
              {Number(invoice.delivery_charge || 0) > 0 && (
                <TotalRow label="Shipping Charges" value={`₹${Number(invoice.delivery_charge).toFixed(2)}`} />
              )}
              {Number(invoice.tax_amount) > 0 && (
                <TotalRow label="Applicable Tax" value={`₹${Number(invoice.tax_amount).toFixed(2)}`} />
              )}
              {Number(invoice.round_off) !== 0 && (
                <TotalRow label="Round Off" value={`₹${Number(invoice.round_off).toFixed(2)}`} />
              )}
              <div style={{ 
                borderTop: '2px solid #1a1a18', 
                marginTop: 16, 
                paddingTop: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <span style={{ fontSize: 18, fontWeight: 700, color: '#1a1a18', letterSpacing: '0.02em' }}>
                  TOTAL
                </span>
                <span style={{ fontSize: 24, fontWeight: 700, color: '#1a1a18' }}>
                  ₹{Number(invoice.total).toFixed(2)}
                </span>
              </div>
            </div>

            {/* Footer Note */}
            {invoice.notes && (
              <div style={{ 
                marginTop: 32,
                padding: 20,
                background: '#f5f4f0',
                borderRadius: 12,
                fontSize: 14,
                color: '#6b6b68',
                lineHeight: 1.6
              }}>
                <strong style={{ color: '#3d3d3a' }}>Note:</strong> {invoice.notes}
              </div>
            )}

            {/* Thank You Message */}
            <div style={{ 
              marginTop: 32, 
              textAlign: 'center',
              padding: '24px 0',
              borderTop: '1px solid #e6e0d8'
            }}>
              <p style={{ fontSize: 15, color: '#3d3d3a', marginBottom: 8 }}>
                Thank you for shopping with us!
              </p>
              <p style={{ fontSize: 13, color: '#9b9b97' }}>
                {invoice.business_name}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Print Styles */}
      <style>{`
        @media print {
          .no-print {
            display: none !important;
          }
          .invoice-container {
            background: white !important;
          }
        }
        
        .spinner {
          border: 3px solid;
          border-radius: 50%;
          animation: spin 1s linear infinite;
        }
        
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

function InfoItem({ icon, label, value }) {
  return (
    <div>
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        gap: 8, 
        marginBottom: 8,
        fontSize: 12,
        fontWeight: 600,
        color: '#6b6b68',
        letterSpacing: '0.08em',
        textTransform: 'uppercase'
      }}>
        {icon}
        {label}
      </div>
      <div style={{ fontSize: 15, fontWeight: 600, color: '#1a1a18' }}>
        {value}
      </div>
    </div>
  );
}

function TotalRow({ label, value, color = '#3d3d3a' }) {
  return (
    <div style={{ 
      display: 'flex', 
      justifyContent: 'space-between',
      padding: '8px 0',
      fontSize: 14,
      color
    }}>
      <span>{label}</span>
      <span style={{ fontWeight: 600 }}>{value}</span>
    </div>
  );
}

const tableHeaderStyle = {
  padding: '12px 16px',
  fontSize: 12,
  fontWeight: 700,
  color: '#c9a96e',
  letterSpacing: '0.08em',
  textAlign: 'left',
  textTransform: 'uppercase'
};

const tableCellStyle = {
  padding: '16px',
  fontSize: 14,
  color: '#3d3d3a'
};
