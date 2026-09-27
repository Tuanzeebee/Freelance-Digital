"use client";

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  UserCheck, 
  Calendar, 
  Globe2, 
  Phone, 
  MapPin, 
  TrendingUp, 
  ShieldCheck, 
  Lock, 
  Upload, 
  Camera, 
  Check, 
  ChevronRight,
  AlertCircle
} from 'lucide-react';

interface KycVerificationViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  isEmbedded?: boolean;
}

type KycStep = 1 | 2 | 3 | 4;

export default function KycVerificationView({ lang = 'VN', isEmbedded = false }: KycVerificationViewProps) {
  const [activeStep, setActiveStep] = useState<KycStep>(1);
  
  // Step 1 Form state (prepopulated with Nguyễn Minh Anh as in the mockup)
  const [fullName, setFullName] = useState("Nguyễn Minh Anh");
  const [dob, setDob] = useState("15/08/2001");
  const [nationality, setNationality] = useState("vn");
  const [phone, setPhone] = useState("+84 912 345 678");
  const [address, setAddress] = useState("123 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh");

  // Step 2 Document upload state
  const [docType, setDocType] = useState<'id' | 'passport'>('id');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedFileUrl, setUploadedFileUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Step 3 Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanComplete, setScanComplete] = useState(false);

  const t = {
    VN: {
      title: "Xác minh danh tính (KYC)",
      desc: "Xác minh danh tính để mở khóa đầy đủ tính năng và tăng độ tin cậy.",
      step1: "Thông tin cá nhân",
      step2: "Giấy tờ tùy thân",
      step3: "Xác thực khuôn mặt",
      step4: "Hoàn tất",
      formLabelName: "Họ và tên",
      formLabelDob: "Ngày sinh",
      formLabelNationality: "Quốc tịch",
      formLabelPhone: "Số điện thoại",
      formLabelAddress: "Địa chỉ",
      whyKycTitle: "Tại sao cần KYC?",
      whyKyc1Title: "Tăng độ tin cậy",
      whyKyc1Desc: "Hồ sơ của bạn sẽ được xác minh, tăng uy tín với client.",
      whyKyc2Title: "Hạn mức giao dịch cao hơn",
      whyKyc2Desc: "Mở khóa các tính năng và hạn mức giao dịch cao hơn.",
      whyKyc3Title: "Bảo vệ tài khoản",
      whyKyc3Desc: "Giúp bảo vệ tài khoản và tuân thủ quy định pháp luật.",
      safetyFooter: "Thông tin của bạn được mã hóa và bảo mật tuyệt đối.",
      continue: "Tiếp tục",
      back: "Quay lại",
      step2Title: "Tải lên tài liệu xác minh",
      step2Desc: "Sử dụng Căn cước công dân hoặc Hộ chiếu còn hạn của bạn.",
      idCard: "Căn cước công dân",
      passport: "Hộ chiếu",
      uploadTitle: "Kéo thả hoặc nhấp để tải tài liệu",
      uploadSubtitle: "Hỗ trợ tệp PNG, JPG hoặc PDF tối đa 10MB",
      uploading: "Đang tải lên và quét OCR bảo mật...",
      uploadSuccess: "Đã nhận dạng tài liệu thành công!",
      step3Title: "Xác thực khuôn mặt sinh trắc học",
      step3Desc: "Vui lòng giữ khuôn mặt của bạn nằm trong khung hình và làm theo hướng dẫn.",
      cameraBtn: "Mở Camera",
      scanning: "Đang phân tích khuôn mặt sinh trắc học...",
      scanSuccess: "Nhận dạng khuôn mặt thành công!",
      step4Title: "Hồ sơ KYC đang được duyệt!",
      step4Desc: "Cảm ơn bạn! Hệ thống đang tự động kiểm chứng dữ liệu on-chain và sẽ hoàn tất trong vòng 5 phút.",
      backHome: "Quay lại Bảng điều khiển"
    },
    EN: {
      title: "Identity Verification (KYC)",
      desc: "Verify your credentials to unlock complete capabilities and earn digital trust flags.",
      step1: "Personal Details",
      step2: "Government ID",
      step3: "Biometric Face Scan",
      step4: "Verification Pending",
      formLabelName: "Full Name",
      formLabelDob: "Date of Birth",
      formLabelNationality: "Nationality",
      formLabelPhone: "Phone Number",
      formLabelAddress: "Residential Address",
      whyKycTitle: "Why undergo KYC?",
      whyKyc1Title: "Earn Maximum Credibility",
      whyKyc1Desc: "Your digital avatar is verified, optimizing contract proposals from direct clients.",
      whyKyc2Title: "Higher Escrow Limits",
      whyKyc2Desc: "Completely lifts transaction volumes and smart contract escrow caps.",
      whyKyc3Title: "Cryptographic Protection",
      whyKyc3Desc: "Fortifies account recoverability and legally guards secure escrow access.",
      safetyFooter: "All details are fully encrypted, hashed, and private.",
      continue: "Continue",
      back: "Back",
      step2Title: "Upload Verification Credentials",
      step2Desc: "Select either your valid National ID Card or International Passport.",
      idCard: "National ID Card",
      passport: "Passport",
      uploadTitle: "Drag & drop or click to upload government asset",
      uploadSubtitle: "Supported formats: PNG, JPG or PDF up to 10MB",
      uploading: "Uploading and secure OCR processing...",
      uploadSuccess: "Document OCR read successfully!",
      step3Title: "Biometric Verification Scan",
      step3Desc: "Fit your face inside the overlay and proceed with the automated scanning guidelines.",
      cameraBtn: "Activate Device Camera",
      scanning: "Analyzing biometric data points...",
      scanSuccess: "Biometric check complete!",
      step4Title: "KYC Documents Under Active Review!",
      step4Desc: "Your submission is actively being decentralized-verified and matched on-chain. Approvals take ~5 minutes.",
      backHome: "Return to Dashboard"
    }
  }[lang];

  // Stop camera stream upon unmount or step change
  useEffect(() => {
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
    };
  }, [cameraStream]);

  // Activate Camera
  const startCamera = async () => {
    try {
      setIsCameraActive(true);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      setCameraStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.warn("Camera permission blocked or unavailable", err);
      // Fallback is handled gracefully with clean mock visual
    }
  };

  const handleScanFace = () => {
    setIsScanning(true);
    setTimeout(() => {
      setIsScanning(false);
      setScanComplete(true);
    }, 2800);
  };

  // Mock document drop handler
  const handleDocUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setUploadedFile(file);
      setIsUploading(true);
      
      const reader = new FileReader();
      reader.onload = (event) => {
        setUploadedFileUrl(event.target?.result as string);
        setTimeout(() => {
          setIsUploading(false);
        }, 1500);
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="space-y-6">
      {/* ---------------- TITLE HEADER ---------------- */}
      {!isEmbedded && (
        <div className="text-left">
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
            {t.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-1">
            {t.desc}
          </p>
        </div>
      )}

      {/* ---------------- STEPS PROGRESS TIMELINE ---------------- */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 p-4 rounded-2xl flex items-center justify-between max-w-4xl mx-auto shadow-[0_2px_12px_rgba(0,0,0,0.01)]">
        {([1, 2, 3, 4] as const).map((stepNum) => {
          const isActive = activeStep === stepNum;
          const isPassed = activeStep > stepNum;
          return (
            <React.Fragment key={stepNum}>
              <div className="flex items-center gap-2">
                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold transition-colors ${
                  isActive 
                    ? 'bg-brand-cobalt text-white' 
                    : isPassed 
                    ? 'bg-emerald-500 text-white' 
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                }`}>
                  {isPassed ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : stepNum}
                </span>
                <span className={`text-[11px] font-extrabold hidden sm:inline ${
                  isActive 
                    ? 'text-slate-800 dark:text-slate-200' 
                    : isPassed 
                    ? 'text-emerald-500 font-bold' 
                    : 'text-slate-400'
                }`}>
                  {t[`step${stepNum}`]}
                </span>
              </div>
              {stepNum < 4 && (
                <div className="flex-1 h-0.5 mx-2 sm:mx-4 bg-slate-200 dark:bg-slate-800 relative">
                  <div className={`absolute top-0 left-0 h-full bg-brand-cobalt transition-all duration-300 ${
                    activeStep > stepNum ? 'w-full' : 'w-0'
                  }`} />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* ---------------- MAIN LAYOUT GRID ---------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        
        {/* ---------------- LEFT PANEL: FORM/STEP CONTAINER ---------------- */}
        <div className="lg:col-span-8 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-3xl p-5 sm:p-6 flex flex-col justify-between shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
          
          <AnimatePresence mode="wait">
            {/* Step 1: Personal details form */}
            {activeStep === 1 && (
              <motion.div
                key="step1-details"
                initial={{ opacity: 0, x: -15 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 15 }}
                className="space-y-4"
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-sans flex items-center gap-2 mb-4">
                  <span className="w-1.5 h-3 bg-[#0052FF] rounded-full" />
                  {t.step1}
                </h3>

                {/* Input Fields */}
                <div className="space-y-3.5">
                  <div className="text-left">
                    <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-1.5">
                      {t.formLabelName}
                    </label>
                    <input 
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161D2E] text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-[#0052FF]"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="text-left relative">
                      <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-1.5">
                        {t.formLabelDob}
                      </label>
                      <div className="relative">
                        <input 
                          type="text"
                          value={dob}
                          onChange={(e) => setDob(e.target.value)}
                          className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161D2E] text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-[#0052FF]"
                        />
                        <Calendar className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      </div>
                    </div>

                    <div className="text-left">
                      <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-1.5">
                        {t.formLabelNationality}
                      </label>
                      <select 
                        value={nationality}
                        onChange={(e) => setNationality(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161D2E] text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-[#0052FF]"
                      >
                        <option value="vn">Việt Nam</option>
                        <option value="us">United States</option>
                        <option value="sg">Singapore</option>
                      </select>
                    </div>
                  </div>

                  <div className="text-left">
                    <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-1.5">
                      {t.formLabelPhone}
                    </label>
                    <div className="relative">
                      <input 
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161D2E] text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-[#0052FF]"
                      />
                      <Phone className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    </div>
                  </div>

                  <div className="text-left">
                    <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-1.5">
                      {t.formLabelAddress}
                    </label>
                    <div className="relative">
                      <input 
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161D2E] text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-[#0052FF]"
                      />
                      <MapPin className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Step 2: Documents upload */}
            {activeStep === 2 && (
              <motion.div
                key="step2-upload"
                initial={{ opacity: 0, x: -15 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 15 }}
                className="space-y-4"
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-sans flex items-center gap-2 mb-2">
                  <span className="w-1.5 h-3 bg-[#0052FF] rounded-full" />
                  {t.step2Title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mb-4">
                  {t.step2Desc}
                </p>

                {/* Doc selector options */}
                <div className="grid grid-cols-2 gap-3 mb-5">
                  <button 
                    onClick={() => setDocType('id')}
                    className={`p-3.5 rounded-2xl border text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      docType === 'id' 
                        ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-sm' 
                        : 'bg-slate-50 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>{t.idCard}</span>
                  </button>
                  <button 
                    onClick={() => setDocType('passport')}
                    className={`p-3.5 rounded-2xl border text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      docType === 'passport' 
                        ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-sm' 
                        : 'bg-slate-50 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <Globe2 className="w-4 h-4" />
                    <span>{t.passport}</span>
                  </button>
                </div>

                {/* Upload drag drop zone */}
                <div className="relative border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#161D2E]/30 rounded-3xl p-8 text-center flex flex-col items-center justify-center min-h-[220px] transition-all hover:border-[#0052FF]/30 group">
                  <input 
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleDocUpload}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                  
                  {isUploading ? (
                    <div className="space-y-3">
                      <div className="w-10 h-10 rounded-full border-2 border-[#0052FF]/20 border-t-[#0052FF] animate-spin mx-auto" />
                      <p className="text-xs font-extrabold text-slate-600 dark:text-slate-300">{t.uploading}</p>
                    </div>
                  ) : uploadedFileUrl ? (
                    <div className="space-y-3">
                      <div className="w-20 h-28 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white mx-auto relative shadow-md">
                        <img src={uploadedFileUrl} alt="Preview" className="w-full h-full object-cover" />
                      </div>
                      <p className="text-xs font-extrabold text-emerald-500 flex items-center justify-center gap-1.5">
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>{t.uploadSuccess} ({uploadedFile?.name})</span>
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 group-hover:text-[#0052FF] group-hover:scale-105 transition-all flex items-center justify-center mx-auto shadow-inner">
                        <Upload className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 font-sans">{t.uploadTitle}</p>
                        <p className="text-[10px] font-bold text-slate-400 mt-1">{t.uploadSubtitle}</p>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* Step 3: Biometric Face Scan */}
            {activeStep === 3 && (
              <motion.div
                key="step3-face"
                initial={{ opacity: 0, x: -15 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 15 }}
                className="space-y-4"
              >
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-sans flex items-center gap-2 mb-2">
                  <span className="w-1.5 h-3 bg-[#0052FF] rounded-full" />
                  {t.step3Title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mb-5">
                  {t.step3Desc}
                </p>

                {/* High Tech Face scan circle container */}
                <div className="relative w-48 h-48 sm:w-56 sm:h-56 mx-auto rounded-full border-4 border-double border-slate-200 dark:border-slate-800 overflow-hidden flex items-center justify-center bg-slate-100 dark:bg-[#161D2E] shadow-lg">
                  {/* Neon HUD Scanning Overlay Lines */}
                  {isScanning && (
                    <motion.div 
                      initial={{ y: "-100%" }}
                      animate={{ y: "100%" }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute left-0 w-full h-1 bg-[#0052FF] shadow-[0_0_12px_#0052FF] z-20"
                    />
                  )}

                  {/* Real Live Camera Video or Mock Animated Overlay */}
                  {isCameraActive && cameraStream ? (
                    <video 
                      ref={videoRef} 
                      autoPlay 
                      playsInline 
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                  ) : (
                    <div className="text-center p-4">
                      <Camera className="w-10 h-10 text-slate-400 dark:text-slate-500 mx-auto mb-2" />
                      {!isCameraActive && (
                        <button 
                          onClick={startCamera}
                          className="px-3.5 py-1.5 bg-brand-cobalt text-white text-[10px] font-extrabold rounded-lg hover:bg-[#0042D0] cursor-pointer"
                        >
                          {t.cameraBtn}
                        </button>
                      )}
                    </div>
                  )}

                  {/* High Tech Vector Frame Overlay */}
                  <div className="absolute inset-0 border-[8px] border-white dark:border-[#121824] rounded-full pointer-events-none" />
                </div>

                {/* Scanning & Success States details */}
                <div className="text-center pt-2">
                  {isScanning ? (
                    <p className="text-xs font-extrabold text-[#0052FF] dark:text-blue-400 animate-pulse">{t.scanning}</p>
                  ) : scanComplete ? (
                    <p className="text-xs font-extrabold text-emerald-500 flex items-center justify-center gap-1.5">
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>{t.scanSuccess}</span>
                    </p>
                  ) : (
                    isCameraActive && (
                      <button 
                        onClick={handleScanFace}
                        className="px-6 py-2.5 bg-brand-cobalt hover:bg-[#0042D0] text-white text-xs font-extrabold rounded-xl cursor-pointer shadow-sm"
                      >
                        Start Scan
                      </button>
                    )
                  )}
                </div>
              </motion.div>
            )}

            {/* Step 4: Submission pending */}
            {activeStep === 4 && (
              <motion.div
                key="step4-success"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="text-center py-6 space-y-4"
              >
                <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/30 text-emerald-500 flex items-center justify-center mx-auto mb-2 scale-110">
                  <ShieldCheck className="w-8 h-8 stroke-[2.5]" />
                </div>

                <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-sans">
                  {t.step4Title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold max-w-md mx-auto leading-relaxed">
                  {t.step4Desc}
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Bottom navigation buttons inside card */}
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800/80 pt-5 mt-6">
            {activeStep > 1 && activeStep < 4 ? (
              <button 
                onClick={() => {
                  setActiveStep(prev => (prev - 1) as KycStep);
                }}
                className="px-5 py-2.5 bg-slate-50 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-100 text-xs font-extrabold rounded-xl transition-all cursor-pointer"
              >
                {t.back}
              </button>
            ) : <div />}

            {activeStep < 4 ? (
              <button 
                onClick={() => {
                  setActiveStep(prev => (prev + 1) as KycStep);
                }}
                className="px-6 py-2.5 bg-brand-cobalt hover:bg-[#0042D0] text-white text-xs font-extrabold rounded-xl transition-all shadow-md shadow-[#0052FF]/10 cursor-pointer flex items-center gap-1"
              >
                <span>{t.continue}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button 
                onClick={() => setActiveStep(1)}
                className="w-full py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-extrabold rounded-xl transition-all cursor-pointer"
              >
                Reset Verification
              </button>
            )}
          </div>
        </div>

        {/* ---------------- RIGHT PANEL: EXPLANATORY BENEFITS ---------------- */}
        <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.01)] flex flex-col justify-between text-left">
          
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-sans flex items-center gap-2 mb-5">
              <AlertCircle className="w-4.5 h-4.5 text-brand-cobalt" />
              {t.whyKycTitle}
            </h3>

            {/* List items */}
            <div className="space-y-4">
              {/* Item 1 */}
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-xl bg-brand-cobalt/10 text-brand-cobalt shrink-0 flex items-center justify-center">
                  <UserCheck className="w-4.5 h-4.5" />
                </div>
                <div className="text-left">
                  <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 leading-normal">{t.whyKyc1Title}</h4>
                  <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 leading-normal mt-0.5">{t.whyKyc1Desc}</p>
                </div>
              </div>

              {/* Item 2 */}
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 text-emerald-500 shrink-0 flex items-center justify-center">
                  <TrendingUp className="w-4.5 h-4.5" />
                </div>
                <div className="text-left">
                  <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 leading-normal">{t.whyKyc2Title}</h4>
                  <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 leading-normal mt-0.5">{t.whyKyc2Desc}</p>
                </div>
              </div>

              {/* Item 3 */}
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950/20 text-purple-500 shrink-0 flex items-center justify-center">
                  <ShieldCheck className="w-4.5 h-4.5" />
                </div>
                <div className="text-left">
                  <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 leading-normal">{t.whyKyc3Title}</h4>
                  <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 leading-normal mt-0.5">{t.whyKyc3Desc}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Secure lock banner footer */}
          <div className="p-3.5 bg-slate-50 dark:bg-[#161D2E]/40 border border-slate-100 dark:border-slate-800/80 rounded-2xl flex gap-2.5 items-center mt-8">
            <Lock className="w-4 h-4 text-brand-cobalt dark:text-blue-400 shrink-0" />
            <p className="text-[9.5px] font-bold text-slate-500 dark:text-slate-400 leading-normal">
              {t.safetyFooter}
            </p>
          </div>

        </div>

      </div>
    </div>
  );
}
