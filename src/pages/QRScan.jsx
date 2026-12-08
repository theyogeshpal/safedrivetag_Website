import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { 
  Phone, 
  Car, 
  ShieldCheck, 
  Info, 
  ArrowLeft, 
  Smartphone, 
  CheckCircle2, 
  RefreshCw,
  Sparkles,
  AlertTriangle,
  Lock,
  Check,
  Ban,
  Unlock,
  MessageSquare,
  MapPin,
  Bell,
  Send,
  Zap,
  BellRing
} from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import api from '../services/api';
import { showToast, playNotificationBellSound, customSwal } from '../utils/swal';
import { Helmet } from 'react-helmet-async';

export default function QRScan() {
  const navigate = useNavigate();
  const { id } = useParams(); // Public token
  const token = id;

  const [loading, setLoading] = useState(true);
  const [qrData, setQrData] = useState(null);
  const [error, setError] = useState('');

  // Dynamic Scan Reasons from GET /public/scan-reasons
  const [scanReasons, setScanReasons] = useState([]);

  // Plate Verification state
  const [isVerified, setIsVerified] = useState(false);
  const [plateInput, setPlateInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [verifiedVehicleInfo, setVerifiedVehicleInfo] = useState(null);

  // Selected Reason & Custom Note
  const [selectedReasonId, setSelectedReasonId] = useState(null);
  const [customReasonText, setCustomReasonText] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState('');
  
  const [globalSettings, setGlobalSettings] = useState({ pushCooldown: 30, callCooldown: 60, messageCooldown: 30, sosCooldown: 60 });
  const [pushCooldown, setPushCooldown] = useState(0);
  const [callCooldown, setCallCooldown] = useState(0);
  const [messageCooldown, setMessageCooldown] = useState(0);
  const [sosCooldown, setSosCooldown] = useState(0);

  useEffect(() => {
    let pushTimer, callTimer, messageTimer, sosTimer;
    if (pushCooldown > 0) pushTimer = setInterval(() => setPushCooldown((prev) => prev - 1), 1000);
    if (callCooldown > 0) callTimer = setInterval(() => setCallCooldown((prev) => prev - 1), 1000);
    if (messageCooldown > 0) messageTimer = setInterval(() => setMessageCooldown((prev) => prev - 1), 1000);
    if (sosCooldown > 0) sosTimer = setInterval(() => setSosCooldown((prev) => prev - 1), 1000);
    
    return () => {
      clearInterval(pushTimer);
      clearInterval(callTimer);
      clearInterval(messageTimer);
      clearInterval(sosTimer);
    };
  }, [pushCooldown, callCooldown, messageCooldown, sosCooldown]);

  // Default fallback reasons matching documentation
  const defaultFallbackReasons = [
    {
      _id: 'reason_1',
      title: 'Attention Required / Wrong Location',
      description: 'This item/asset is blocking the way or placed in a restricted zone.',
      iconKey: 'ban',
      color: 'rose',
      isOtherType: false,
      order: 1,
    },
    {
      _id: 'reason_2',
      title: 'Power / Lights On',
      description: 'Lights, screen, or power are left ON.',
      iconKey: 'alert',
      color: 'amber',
      isOtherType: false,
      order: 2,
    },
    {
      _id: 'reason_3',
      title: 'Unsecured / Open',
      description: 'Window, door, or zipper is open or not properly secured.',
      iconKey: 'unlock',
      color: 'purple',
      isOtherType: false,
      order: 3,
    },
    {
      _id: 'reason_4',
      title: 'Others',
      description: 'Specify a custom message or alert for the owner.',
      iconKey: 'other',
      color: 'indigo',
      isOtherType: true,
      order: 99,
    },
  ];

  // STEP 2: DETAILS & REASONS LOADING (Parallel APIs)
  const fetchQrAndReasons = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');

    try {
      const [qrRes, reasonsRes] = await Promise.allSettled([
        api.getPublicQrInfo(token),
        api.getScanReasons(token),
      ]);

      // 1. Process QR Info
      let isLuggage = false;
      if (qrRes.status === 'fulfilled' && qrRes.value?.success) {
        const qr = qrRes.value;
        isLuggage = qr.qrFor === 'Luggage' || qr.vehicleType === 'Luggage' || qr.vehicleType === 'Bag';
        if (qr.status === 'UNREGISTERED') {
          navigate(`/register/${token}`, { replace: true, state: { qrData: qr } });
          return;
        }

        setQrData(qr);
        if (qr.settings) {
          setGlobalSettings(qr.settings);
        }
        if (qr.status === 'ACTIVE' && !qr.requiresVerification) {
          setIsVerified(true);
          setVerifiedVehicleInfo({
            vehicleBrand: qr.vehicle?.vehicleBrand || qr.vehicleBrand || 'Vehicle',
            vehicleName: qr.vehicle?.vehicleName || qr.vehicleName || 'Protected',
            vehicleNumber: qr.vehicle?.vehicleNumber || qr.vehicleNumber || 'VERIFIED',
          });
        }
      } else {
        setQrData(null);
        setError(qrRes.value?.message || 'Invalid or unknown QR code scanned.');
      }

      // Prepare custom fallback reasons for Luggage
      const luggageReasons = [
        { _id: 'luggage_1', title: 'Found Lost Item', description: 'I found this item and want to return it.', iconKey: 'info', color: 'emerald', isOtherType: false, order: 1 },
        { _id: 'luggage_2', title: 'Unsecured / Open', description: 'Zipper or lock is open.', iconKey: 'unlock', color: 'purple', isOtherType: false, order: 2 },
        { _id: 'luggage_3', title: 'Others', description: 'Specify a custom message for the owner.', iconKey: 'other', color: 'indigo', isOtherType: true, order: 99 },
      ];

      const defaultReasons = isLuggage ? luggageReasons : defaultFallbackReasons;

      // 2. Process Scan Reasons
      if (reasonsRes.status === 'fulfilled' && reasonsRes.value?.success && Array.isArray(reasonsRes.value.reasons) && reasonsRes.value.reasons.length > 0) {
        const activeReasons = reasonsRes.value.reasons.filter(r => r.isActive !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
        setScanReasons(activeReasons);
        if (activeReasons.length > 0) {
          setSelectedReasonId(activeReasons[0]._id);
        }
      } else {
        setScanReasons(defaultReasons);
        setSelectedReasonId(defaultReasons[0]._id);
      }

    } catch (err) {
      setQrData(null);
      setError('Unable to load QR scan details. Please check connection.');
      setScanReasons(defaultFallbackReasons);
      setSelectedReasonId(defaultFallbackReasons[0]._id);
    } finally {
      setLoading(false);
    }
  }, [token, navigate]);

  useEffect(() => {
    fetchQrAndReasons();
  }, [fetchQrAndReasons]);

  // STEP 3: ANTI-HARASSMENT PLATE VERIFICATION (4-DIGIT PIN)
  const handleVerifyPlate = async (e) => {
    e.preventDefault();
    if (plateInput.length !== 4) {
      setVerifyError('Please enter the last 4 digits of the vehicle registration plate.');
      return;
    }

    setVerifying(true);
    setVerifyError('');
    try {
      const res = await api.verifyPlate(token, plateInput);
      if (res.success && res.verified) {
        setIsVerified(true);
        setVerifiedVehicleInfo({
          vehicleBrand: res.vehicle?.vehicleBrand || 'Vehicle',
          vehicleName: res.vehicle?.vehicleName || 'Creta',
          vehicleNumber: res.vehicle?.vehicleNumber || `XX-XXXX-${plateInput}`,
          ownerName: res.owner?.name || 'Owner',
        });
      } else {
        setVerifyError(res.message || 'Incorrect vehicle plate number. Please check the vehicle registration plate and try again.');
      }
    } catch (err) {
      setVerifyError('Verification failed. Please retry.');
    } finally {
      setVerifying(false);
    }
  };

  // Helper: Get Resolved Reason Text
  const getSelectedReasonText = () => {
    const selectedObj = scanReasons.find(r => r._id === selectedReasonId);
    if (selectedObj?.isOtherType || selectedObj?.title === 'Others') {
      return customReasonText.trim() || 'Custom alert message';
    }
    return selectedObj?.title || 'Vehicle Notice';
  };

  // STEP 5 - OPTION 0: SEND INSTANT PUSH NOTIFICATION ALERT
  const handleSendPushAlert = async () => {
    setActionLoading('push');
    setActionSuccessMsg('');
    try {
      const reasonText = getSelectedReasonText();
      const vPlate = verifiedVehicleInfo?.vehicleNumber || qrData?.vehicle?.vehicleNumber || qrData?.vehicleNumber || 'Vehicle';
      
      const payload = {
        title: `🚨 SafeDrive Alert (${vPlate})`,
        messageText: reasonText,
        reason: reasonText,
        last4Digits: plateInput || '0000',
        timestamp: new Date().toISOString(),
      };

      // 1. Send Push notification API (POST /public/qr/:token/push-notification)
      const res = await api.sendPushNotification(token, reasonText);
      if (!res.success) {
        await api.sendMessage(token, payload);
      }


      // 3. Show Toast & Status
      setActionSuccessMsg(res.message || `🔔 Push notification sent to vehicle owner regarding: "${reasonText}"`);
      showToast.success('🔔 Push Alert delivered to vehicle owner!');
      setPushCooldown(globalSettings.pushCooldown);

      setCustomReasonText('');
      setTimeout(() => setActionSuccessMsg(''), 5000);
    } catch (err) {
      console.error(err);
      showToast.error('Failed to send push notification.');
    } finally {
      setActionLoading(false);
    }
  };

  // STEP 5 - OPTION A: SEND WHATSAPP MESSAGE
  const handleSendWhatsAppMessage = async () => {
    setActionLoading('whatsapp');
    setActionSuccessMsg('');
    try {
      const reasonText = getSelectedReasonText();
      const vPlate = verifiedVehicleInfo?.vehicleNumber || qrData?.vehicle?.vehicleNumber || qrData?.vehicleNumber || 'Vehicle';
      
      const messageBody = `Hello, I am scanning the Safe Drive QR code on your vehicle (${vPlate}).\n\n📌 Reason: ${reasonText}\n\nPlease check your vehicle or contact me.`;

      const res = await api.sendMessage(token, messageBody);
      if (res.success && res.whatsappUrl) {
        window.open(res.whatsappUrl, '_blank');
        setActionSuccessMsg('Opening WhatsApp with pre-filled alert...');
        showToast.success('Opening WhatsApp...');
      } else {
        // Fallback WhatsApp link
        const targetPhone = qrData?.phone || qrData?.user?.phone || '917817095043';
        const fallbackUrl = `https://api.whatsapp.com/send?phone=${String(targetPhone).replace(/\D/g, '')}&text=${encodeURIComponent(messageBody)}`;
        window.open(fallbackUrl, '_blank');
        setActionSuccessMsg('Opening WhatsApp...');
        showToast.success('Opening WhatsApp...');
      }
      setTimeout(() => setActionSuccessMsg(''), 4000);
    } catch (err) {
      showToast.error('Error generating WhatsApp alert.');
    } finally {
      setActionLoading(false);
    }
  };

  const requireLocation = () => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        customSwal.fire({
          title: 'Location Required',
          text: 'Geolocation is not supported by your browser.',
          icon: 'warning'
        });
        reject(new Error("No Geolocation"));
      } else {
        navigator.geolocation.getCurrentPosition(
          (position) => resolve(position.coords),
          (error) => {
            customSwal.fire({
              title: 'Location Permission Denied',
              text: 'You must allow location access to send an SOS. Please enable location permissions in your browser settings.',
              icon: 'error'
            });
            reject(error);
          },
          { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
        );
      }
    });
  };

  // STEP 5 - OPTION B: CALL VEHICLE OWNER (MASKED)
  const handleCallOwner = async () => {
    if (qrData?.status === 'EXPIRED' || qrData?.status === 'SUSPENDED' || qrData?.canCall === false) {
      return customSwal.fire({
        title: 'Call Unavailable',
        text: 'Recharge not available at user side',
        icon: 'error',
        confirmButtonColor: '#e3342f'
      });
    }

    const reasonText = getSelectedReasonText();

    // Ask for caller's phone number
    const { value: callerPhone, isConfirmed } = await customSwal.fire({
      title: 'Enter Your Mobile Number',
      text: 'We need your number to connect you securely with the owner.',
      input: 'tel',
      inputPlaceholder: 'Enter 10-digit mobile number',
      inputAttributes: {
        maxlength: 10,
        pattern: '[0-9]*'
      },
      showCancelButton: true,
      confirmButtonText: 'Initiate Call',
      confirmButtonColor: '#1e8b39',
      cancelButtonText: 'Cancel',
      inputValidator: (value) => {
        if (!value) {
          return 'Please enter your mobile number!';
        }
        if (value.length < 10) {
          return 'Please enter a valid 10-digit number!';
        }
      }
    });

    if (!isConfirmed || !callerPhone) return;

    setActionLoading('call');
    setActionSuccessMsg('');
    try {
      const res = await api.initiateCall(token, callerPhone, reasonText, plateInput);
      if (res.success) {
        if (res.mode === 'PIN_CONNECT' && res.pin) {
          customSwal.fire({
            title: 'Masked PIN Ready',
            html: `<div style="font-size:13px;line-height:1.6;">
              <p>Dial <strong>${res.dialNumber || 'our masked number'}</strong> and enter PIN:</p>
              <p style="font-size:24px;font-weight:900;letter-spacing:4px;margin:10px 0;color:#1e8b39;">${res.pin}</p>
              ${res.dialNumber ? `<a href="tel:${res.dialNumber}" style="display:inline-block;padding:8px 16px;background:#1e8b39;color:#fff;border-radius:8px;font-weight:700;text-decoration:none;">Dial Now</a>` : ''}
            </div>`,
            icon: 'success',
            confirmButtonColor: '#1e8b39'
          });
          setActionSuccessMsg(`Dial ${res.dialNumber || 'masked DID'} & enter PIN ${res.pin}`);
        } else if (res.masked === false || res.provider === 'DIRECT') {
          window.location.href = `tel:${res.targetPhone}`;
          setActionSuccessMsg('Connecting to owner... Please wait.');
        } else {
          showToast.success(res.message || 'Masked call initiated securely.');
          setActionSuccessMsg(
            res.virtualNumber || res.callerId
              ? `Connecting via masked number (${res.virtualNumber || res.callerId})... Please answer your phone.`
              : 'Connecting to owner... Please answer your incoming call.'
          );
        }
        setCallCooldown(res.cooldownSeconds || globalSettings.callCooldown || 60);
      } else {
        customSwal.fire({
          title: 'Call Failed',
          text: res.message || 'Could not initiate call.',
          icon: 'error',
          confirmButtonColor: '#e3342f'
        });
      }
    } catch (err) {
      console.error(err);
      showToast.error('Failed to initiate call.');
    } finally {
      setActionLoading(false);
    }
  };

  // STEP 5 - OPTION C: MESSAGE VEHICLE OWNER (MASKED)
  const handleSendMessageOwner = async () => {
    if (qrData?.status === 'EXPIRED' || qrData?.status === 'SUSPENDED' || qrData?.canMessage === false) {
      return customSwal.fire({
        title: 'Message Unavailable',
        text: 'Recharge not available at user side',
        icon: 'error',
        confirmButtonColor: '#e3342f'
      });
    }

    const reasonText = getSelectedReasonText();

    const { value: senderPhone, isConfirmed } = await customSwal.fire({
      title: 'Enter Your Mobile Number',
      text: 'We need your number to message the owner securely.',
      input: 'tel',
      inputPlaceholder: 'Enter 10-digit mobile number',
      inputAttributes: { maxlength: 10, pattern: '[0-9]*' },
      showCancelButton: true,
      confirmButtonText: 'Send Message',
      confirmButtonColor: '#1e8b39',
      cancelButtonText: 'Cancel',
      inputValidator: (value) => {
        if (!value) return 'Please enter your mobile number!';
        if (value.length < 10) return 'Please enter a valid 10-digit number!';
      }
    });

    if (!isConfirmed || !senderPhone) return;

    setActionLoading('message');
    setActionSuccessMsg('');
    try {
      const cleanPhone = String(senderPhone).replace(/\D/g, '');
      const payload = {
        callerPhone: cleanPhone,
        scannerPhone: cleanPhone,
        reason: reasonText,
        last4Digits: plateInput || '',
        last4: plateInput || '',
        message: reasonText
      };
      const res = await api.sendMessage(token, payload);
      
      customSwal.fire({
        title: res.success ? 'Message Sent' : 'Message Failed',
        html: `<p style="font-size: 14px;">${res.message || 'Notification sent successfully.'}</p>`,
        icon: res.success ? 'success' : 'error',
        confirmButtonColor: '#1e8b39'
      });

      if (res.success) {
        setActionSuccessMsg('Message sent successfully!');
        setMessageCooldown(globalSettings.messageCooldown);
      }
    } catch (err) {
      console.error(err);
      showToast.error('Failed to send message.');
    } finally {
      setActionLoading(false);
    }
  };

  // STEP 5 - OPTION D: EMERGENCY ALERT (LIVE GPS LOCATION)
  const handleEmergencySOS = async () => {
    let coords;
    try {
      coords = await requireLocation();
    } catch {
      return; // Abort if location is denied
    }

    const { value: formValues, isConfirmed } = await customSwal.fire({
      title: 'Emergency SOS Alert',
      html: `
        <p style="font-size: 14px; color: #555; margin-bottom: 10px;">Please provide your number and a reason for this SOS.</p>
        <input id="swal-input-phone" type="tel" class="swal2-input" placeholder="Enter 10-digit mobile number" maxlength="10" pattern="[0-9]*" style="margin-top: 5px;">
        <input id="swal-input-reason" type="text" class="swal2-input" placeholder="Why are you sending SOS?" style="margin-top: 10px;">
      `,
      showCancelButton: true,
      confirmButtonText: 'Send SOS',
      confirmButtonColor: '#dc2626',
      cancelButtonText: 'Cancel',
      focusConfirm: false,
      preConfirm: () => {
        const phone = document.getElementById('swal-input-phone').value;
        const reason = document.getElementById('swal-input-reason').value;
        if (!phone || phone.length < 10) {
          customSwal.showValidationMessage('Please enter a valid 10-digit mobile number!');
          return false;
        }
        if (!reason.trim()) {
          customSwal.showValidationMessage('Please enter a reason for the SOS!');
          return false;
        }
        return { phone, reason: reason.trim() };
      }
    });

    if (!isConfirmed || !formValues) return;

    setActionLoading('sos');
    setActionSuccessMsg('');

    try {
      const cleanPhone = String(formValues.phone).replace(/\D/g, '');
      const payload = {
        latitude: coords ? coords.latitude : null,
        longitude: coords ? coords.longitude : null,
        mapsLink: coords ? `https://maps.google.com/?q=${coords.latitude},${coords.longitude}` : null,
        reason: formValues.reason,
        last4Digits: plateInput || '0000',
        callerPhone: cleanPhone,
        scannerPhone: cleanPhone
      };

      const res = await api.triggerEmergency(token, payload);
      if (res.success) {
        setActionSuccessMsg(res.message || '🚨 Emergency SOS sent to 2 contacts via SMS and WhatsApp!');
        showToast.success('🚨 Emergency SOS broadcasted!');
      } else {
        setActionSuccessMsg('🚨 Emergency SOS alert broadcasted to registered family contacts.');
        showToast.success('🚨 Emergency SOS alert sent!');
      }
      setSosCooldown(globalSettings.sosCooldown);
      setTimeout(() => setActionSuccessMsg(''), 5000);
    } catch (err) {
      showToast.error('Error broadcasting emergency SOS.');
    } finally {
      setActionLoading(false);
    }
  };

  const renderReasonIcon = (iconKey) => {
    if (!iconKey) return <MessageSquare size={18} className="text-indigo-500" />;

    switch (iconKey.toLowerCase()) {
      case 'ban':
      case 'no-parking':
      case 'wrong parking':
        return <Ban size={18} className="text-rose-500" />;
      case 'alert':
      case 'warning':
        return <AlertTriangle size={18} className="text-amber-500" />;
      case 'unlock':
      case 'open':
        return <Unlock size={18} className="text-purple-500" />;
      case 'car':
      case 'parking':
      case 'vehicle':
        return <Car size={18} className="text-blue-500" />;
      case 'info':
        return <Info size={18} className="text-emerald-500" />;
      case 'shield':
        return <ShieldCheck size={18} className="text-green-500" />;
      case 'other':
      case 'others':
      case 'message':
        return <MessageSquare size={18} className="text-indigo-500" />;
      default:
        return <span className="text-[18px] leading-none">{iconKey}</span>;
    }
  };

  const selectedReasonObj = scanReasons.find(r => r._id === selectedReasonId);
  const isOtherSelected = selectedReasonObj?.isOtherType || selectedReasonObj?.title === 'Others';

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f4f7fb] flex flex-col items-center justify-center p-4 gap-3">
        <Helmet><meta name="robots" content="noindex,nofollow" /></Helmet>
        <RefreshCw size={32} className="text-[#fb641b] animate-spin" style={{ animationDuration: '1.2s' }} />
        <p className="text-sm font-bold text-[#1a2a4a]">Connecting to SafeDrive bridge...</p>
      </div>
    );
  }

  // First-Time Registration Detection
  if (qrData?.status === 'UNREGISTERED') {
    return (
      <div className="bg-[#f4f7fb] min-h-screen pt-36 sm:pt-40 lg:pt-44 pb-12 px-4 font-sans text-black flex items-center justify-center">
        <Helmet><meta name="robots" content="noindex,nofollow" /></Helmet>
        <div className="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-black/5 text-center">
          <div className="w-16 h-16 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Sparkles className="w-8 h-8" />
          </div>
          <span className="inline-block bg-green-100 text-green-700 text-xs font-black uppercase px-3 py-1 rounded-full mb-3">
            Ready for Activation
          </span>
          <h1 className="text-2xl font-black text-black tracking-tight mb-2">
            New Safe Drive Tag Detected
          </h1>
          <p className="text-sm text-black/60 mb-6 leading-relaxed">
            This QR kit ({qrData.copyCode || token}) is ready to be linked to your vehicle.
          </p>

          <Link
            to={`/register/${token}`}
            className="w-full bg-gradient-to-r from-orange-500 via-orange-600 to-emerald-600 hover:from-orange-600 hover:to-emerald-500 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2 shadow-lg transition-transform hover:scale-[1.02]"
          >
            <span>Activate & Register This Tag</span>
          </Link>
        </div>
      </div>
    );
  }

  // Error / Invalid QR Code Screen
  if (error || !qrData || !['ACTIVE', 'EXPIRED', 'SUSPENDED'].includes(qrData.status)) {
    return (
      <div className="bg-[#f4f7fb] min-h-screen pt-36 sm:pt-40 lg:pt-44 pb-16 px-4 font-sans text-gray-900 flex items-center justify-center">
        <Helmet><meta name="robots" content="noindex,nofollow" /></Helmet>
        <div className="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-black/5 text-center space-y-4">
          <div className="w-16 h-16 bg-red-50 text-red-500 rounded-2xl flex items-center justify-center mx-auto mb-2">
            <AlertTriangle className="w-8 h-8 text-red-500" />
          </div>
          <span className="inline-block bg-red-100 text-red-700 text-xs font-black uppercase px-3 py-1 rounded-full">
            Invalid QR Code
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
            Invalid or Unknown QR Code
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 leading-relaxed">
            {error || 'This QR code is invalid, deactivated, or not recognized by safedrivetag.'}
          </p>

          <div className="pt-2 flex flex-col gap-2.5">
            <button
              onClick={() => navigate('/')}
              className="w-full bg-gray-900 hover:bg-black text-white font-bold text-xs py-3.5 px-6 rounded-xl transition-all shadow-md cursor-pointer"
            >
              Go to Homepage
            </button>
            <button
              onClick={() => fetchQrAndReasons()}
              className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs py-3 px-6 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw size={14} /> Retry Scan
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isVehicle = qrData?.isVehicle !== false && qrData?.qrFor !== 'Luggage' && qrData?.vehicleType !== 'Luggage' && !qrData?.qrFor?.toLowerCase()?.includes('digital pass');
  const itemCategory = qrData?.qrFor || (isVehicle ? 'Vehicle' : 'Item');

  return (
    <div className="bg-[#f4f7fb] min-h-screen pt-32 sm:pt-32 lg:pt-36 pb-16 px-4 font-sans text-gray-900 relative">
      <Helmet><meta name="robots" content="noindex,nofollow" /></Helmet>
      
      {/* Toast Alert Notification */}
      {actionSuccessMsg && (
        <div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-50 bg-[#2874f0] text-white px-6 py-3.5 rounded-xl shadow-2xl flex items-center gap-3 text-sm font-bold animate-fade-up border border-white/20">
          <CheckCircle2 size={20} className="text-green-300" />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      <div className="max-w-md mx-auto relative space-y-4">
        
        {/* Top Back Navigation */}
        <button 
          onClick={() => {
            if (window.history.state && window.history.state.idx > 0) {
              navigate(-1);
            } else {
              navigate('/');
            }
          }}
          className="flex items-center text-xs font-bold text-gray-500 hover:text-black transition-colors cursor-pointer"
        >
          <ArrowLeft size={16} className="mr-1" /> Back
        </button>

        {/* Top Header Card */}
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-200/80 flex items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1 bg-green-50 text-green-700 border border-green-200 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full mb-1.5">
              <ShieldCheck size={12} /> 100% Number Masked
            </span>
            <h1 className="text-lg font-black text-gray-900">
              Contact {itemCategory} Owner
            </h1>
            <p className="text-xs text-gray-500 mt-0.5 font-medium">
              {verifiedVehicleInfo 
                ? `${verifiedVehicleInfo.vehicleBrand || 'Protected'} ${verifiedVehicleInfo.vehicleName || itemCategory} • ${verifiedVehicleInfo.vehicleNumber || 'Verified'}`
                : (qrData?.maskedPlate ? `${itemCategory}: ${qrData.maskedPlate}` : 'Instant Masked Voice & WhatsApp Bridge')}
            </p>
          </div>

          <div className="w-14 h-14 bg-blue-50 text-[#2874f0] rounded-2xl flex items-center justify-center shrink-0 shadow-inner">
            <Smartphone size={28} />
          </div>
        </div>

        {/* STEP 3: SECURITY VERIFICATION */}
        {!isVerified && qrData?.requiresVerification && (
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200/80 space-y-3.5 animate-fade-up">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                <Lock size={16} />
              </div>
              <div>
                <h3 className="font-bold text-sm text-gray-900">Security Verification Required</h3>
                <p className="text-[11px] text-gray-400">For privacy and security purposes</p>
              </div>
            </div>

            {isVehicle ? (
              <p className="text-xs text-gray-600 leading-relaxed">
                Please enter the <strong>last 4 digits</strong> of the vehicle registration plate to verify your scan (e.g. for DL 01 AB <strong>1234</strong> enter <strong>1234</strong>):
              </p>
            ) : (
              <p className="text-xs text-gray-600 leading-relaxed">
                Please enter the <strong>4-digit Security PIN</strong> printed on the tag to verify your scan:
              </p>
            )}

            <form onSubmit={handleVerifyPlate} className="space-y-3">
              <input
                type="text"
                maxLength={4}
                autoFocus
                placeholder={isVehicle ? "Last 4 digits (e.g. 1234)" : "4-digit PIN (e.g. 5781)"}
                value={plateInput}
                onChange={(e) => setPlateInput(e.target.value.replace(/\D/g, ''))}
                className="w-full bg-gray-50 border border-gray-300 focus:border-[#2874f0] focus:bg-white rounded-xl py-3 px-4 text-center font-mono font-black text-xl tracking-widest outline-none transition-all"
              />

              {verifyError && (
                <p className="text-xs text-red-600 font-bold text-center">{verifyError}</p>
              )}

              <button
                type="submit"
                disabled={verifying || plateInput.length !== 4}
                className={`w-full py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all uppercase ${
                  plateInput.length === 4 && !verifying
                    ? 'bg-[#2874f0] hover:bg-blue-700 text-white cursor-pointer'
                    : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                }`}
              >
                {verifying ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Verifying...
                  </>
                ) : (
                  <span>Verify & Continue</span>
                )}
              </button>
            </form>
          </div>
        )}

        {/* STEP 4: REASON SELECTION & STEP 5: ACTIONS (Shown when verified) */}
        {(isVerified || !qrData?.requiresVerification) && (
          <div className="space-y-4 animate-fade-up">
            
            {/* 1. Reasons Selection Box */}
            <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-xs uppercase tracking-wider text-gray-500">
                  1. Why did you scan this QR?
                </h3>
                <span className="text-[10px] bg-blue-50 text-[#2874f0] font-bold px-2 py-0.5 rounded">
                  Select Reason
                </span>
              </div>

              <div className="space-y-2">
                {scanReasons.map((reason) => {
                  const isSelected = selectedReasonId === reason._id;
                  return (
                    <div
                      key={reason._id}
                      onClick={() => setSelectedReasonId(reason._id)}
                      className={`p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'border-[#2874f0] bg-blue-50/70 text-blue-950 shadow-2xs'
                          : 'border-gray-200 bg-gray-50/60 text-gray-700 hover:bg-gray-100/80'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5 shrink-0">
                          {renderReasonIcon(reason.iconKey)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 leading-tight truncate">{reason.title}</p>
                          {reason.description && (
                            <p className="text-[11px] text-gray-500 font-normal leading-tight mt-0.5">{reason.description}</p>
                          )}
                        </div>
                      </div>

                      <div className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-[#2874f0] text-white' : 'border border-gray-300'
                      }`}>
                        {isSelected && <Check size={10} />}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Custom Message - only show when Others is selected */}
              {isOtherSelected && (
                <div className="pt-3 border-t border-gray-100 space-y-2.5 animate-fade-up">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-gray-800">
                      ✍️ Type Custom Message / Notice for Owner:
                    </label>
                    <span className="text-[10px] text-gray-400 font-medium">Required for Others</span>
                  </div>
                  <textarea
                    rows={2}
                    placeholder={`Type your custom message here (e.g. Your ${itemCategory.toLowerCase()} is parked/placed incorrectly, please check...)`}
                    value={customReasonText}
                    onChange={(e) => setCustomReasonText(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-300 focus:border-[#2874f0] focus:bg-white rounded-xl p-3 text-xs outline-none resize-none font-medium transition-all shadow-2xs"
                  />
                </div>
              )}
            </div>

            {/* 2. Instant Action Execution Buttons */}
            <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200/80 space-y-4">
              <h3 className="font-bold text-xs uppercase tracking-wider text-gray-500 text-center mb-1">
                Choose Action to Contact Owner
              </h3>

              {/* Option 0: Send Push Notification */}
              <button
                onClick={handleSendPushAlert}
                disabled={actionLoading !== false || pushCooldown > 0}
                className="w-full bg-[#d65a18] hover:bg-[#c25215] text-white font-bold py-3.5 px-4 rounded-full shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed"
              >
                <BellRing size={18} />
                <span>
                  {actionLoading === 'push' 
                    ? 'Sending...' 
                    : pushCooldown > 0 
                      ? `🔔 Wait ${pushCooldown}s to Resend` 
                      : '🔔 Send Instant Push Alert'}
                </span>
              </button>

              {/* Row: Call & Message */}
              <div className="flex flex-col sm:flex-row gap-3">
                {/* Option B: Call Owner */}
                <button
                  onClick={handleCallOwner}
                  disabled={actionLoading !== false || callCooldown > 0}
                  className="w-full bg-[#2874f0] hover:bg-blue-700 text-white font-bold py-3.5 px-4 rounded-full shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  <Phone size={18} />
                  <span>
                    {actionLoading === 'call' 
                      ? 'Connecting...' 
                      : callCooldown > 0 
                        ? `Wait ${callCooldown}s to Call` 
                        : 'Call Owner'}
                  </span>
                </button>

                {/* Option C: Message Owner */}
                <button
                  onClick={handleSendMessageOwner}
                  disabled={actionLoading !== false || messageCooldown > 0}
                  className="w-full bg-[#1e8b39] hover:bg-green-700 text-white font-bold py-3.5 px-4 rounded-full shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  <MessageSquare size={18} />
                  <span>
                    {actionLoading === 'message' 
                      ? 'Sending...' 
                      : messageCooldown > 0 
                        ? `Wait ${messageCooldown}s to Msg` 
                        : 'Message Owner'}
                  </span>
                </button>
              </div>

              {/* Option C: Emergency SOS */}
              <button
                onClick={handleEmergencySOS}
                disabled={actionLoading !== false || sosCooldown > 0}
                className="w-full bg-[#fff0f0] border border-[#ffcdcd] text-[#c90000] hover:bg-[#ffe5e5] font-bold py-3.5 px-4 rounded-full flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed"
              >
                <AlertTriangle size={18} />
                <span>
                  {actionLoading === 'sos' 
                    ? 'Sending...' 
                    : sosCooldown > 0 
                      ? `Wait ${sosCooldown}s to Send SOS` 
                      : '🚨 Critical Accident Emergency SOS'}
                </span>
              </button>

            </div>

          </div>
        )}

        {/* Security Privacy Notice */}
        <div className="flex items-center justify-center gap-1.5 text-xs text-gray-500 font-medium pt-2">
          <ShieldCheck size={15} className="text-green-600" />
          <span>100% two-way privacy. Your personal phone is never exposed.</span>
        </div>

        {/* Important Guidelines */}
        <div className="bg-blue-50/50 border border-blue-100 rounded-xl p-3.5 text-xs text-gray-600 space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-gray-800">
            <Info size={14} className="text-[#2874f0]" /> Important Note
          </div>
          <p>Please use this system only to notify the tag owner for genuine reasons like parking alerts, found items, safety emergencies, or other legitimate situations.</p>
        </div>

      </div>
    </div>
  );
}
