"use client";

import React, { useState, useRef, useEffect } from 'react';
import { 
  Search, 
  Send, 
  Paperclip, 
  Smile, 
  Phone, 
  Video, 
  Info, 
  Briefcase,
  Link,
  ChevronDown,
  ExternalLink,
  Layers,
  Globe
} from 'lucide-react';

interface ChatMessagesViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
}

interface MessageItem {
  id: number;
  sender: 'me' | 'huy' | string;
  text: string;
  time: string;
  read?: boolean;
  liked?: boolean;
}

export default function ChatMessagesView({ lang = 'VN' }: ChatMessagesViewProps) {
  const [chatInput, setChatInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [chatMessages, setChatMessages] = useState<MessageItem[]>([
    { id: 1, sender: 'huy', text: lang === 'VN' ? 'Chào Anh, mình đã xem qua bản thiết kế.' : 'Hi Anh, I have reviewed the design.', time: '10:28 AM' },
    { id: 2, sender: 'me', text: lang === 'VN' ? 'Chào Huy, mình vừa gửi liên kết đính kèm dự án Landing Page tại đây nhé: https://cap2blockchain.com/projects/p1' : 'Hi Huy, I have attached the project details for the Landing Page here: https://cap2blockchain.com/projects/p1', time: '10:29 AM', read: true },
    { id: 3, sender: 'huy', text: lang === 'VN' ? 'Tuyệt vời! Đúng những gì mình cần. Cảm ơn bạn!' : 'Excellent! Exactly what I need. Thank you!', time: '10:30 AM', liked: true }
  ]);

  const [projects] = useState([
    {
      id: 'p1',
      title: lang === 'VN' ? "Xây dựng Landing Page Web3 Freelance" : "Build Web3 Freelance Landing Page",
      role: 'client' as const,
      budget: "600 USDC",
      status: lang === 'VN' ? "Đã Ký Quỹ" : "Escrowed",
      statusColor: "text-blue-500 bg-blue-500/10 dark:bg-blue-500/20 border-blue-500/20"
    },
    {
      id: 'p2',
      title: lang === 'VN' ? "Kiểm thử Bảo mật Smart Contract ERC-20" : "ERC-20 Smart Contract Audit & Testing",
      role: 'client' as const,
      budget: "1,200 USDC",
      status: lang === 'VN' ? "Đang Thực Hiện" : "In Progress",
      statusColor: "text-amber-500 bg-amber-500/10 dark:bg-amber-500/20 border-amber-500/20"
    },
    {
      id: 'p3',
      title: lang === 'VN' ? "Tích hợp Ví Base & Solana Gateway" : "Integrate Base Wallet & Solana Gateway",
      role: 'freelancer' as const,
      budget: "800 USDC",
      status: lang === 'VN' ? "Hoàn Thành" : "Completed",
      statusColor: "text-emerald-500 bg-emerald-500/10 dark:bg-emerald-500/20 border-emerald-500/20"
    }
  ]);
  const [selectedProjectId, setSelectedProjectId] = useState('p1');
  const [showProjectDropdown, setShowProjectDropdown] = useState(false);

  const getLinkPreviewData = (text: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const match = text.match(urlRegex);
    if (!match) return null;
    
    const url = match[0];
    
    if (url.includes('projects/p1')) {
      return {
        url,
        domain: 'cap2blockchain.com',
        title: lang === 'VN' ? "Xây dựng Landing Page Web3 Freelance" : "Build Web3 Freelance Landing Page",
        description: lang === 'VN' 
          ? "Nền tảng ký quỹ tự động và tuyển dụng Freelance Web3, tích hợp ví thông minh, thanh toán stablecoin tức thì." 
          : "Automated escrow platform & Web3 Freelance recruitment, integrating smart wallet & instant stablecoin settlement.",
        image: "https://picsum.photos/seed/web3-landing/500/280",
        budget: "600 USDC",
        role: "Client"
      };
    }
    
    if (url.includes('projects/p2')) {
      return {
        url,
        domain: 'cap2blockchain.com',
        title: lang === 'VN' ? "Kiểm thử Bảo mật Smart Contract ERC-20" : "ERC-20 Smart Contract Audit & Testing",
        description: lang === 'VN'
          ? "Rà soát mã nguồn chuyên sâu chống các lỗ hổng Reentrancy, Overflow, tối ưu hóa gas fee cho smart contract."
          : "Deep source code audit targeting Reentrancy, Overflow bugs & smart contract gas optimization.",
        image: "https://picsum.photos/seed/security-p2/500/280",
        budget: "1,200 USDC",
        role: "Client"
      };
    }

    if (url.includes('projects/p3')) {
      return {
        url,
        domain: 'cap2blockchain.com',
        title: lang === 'VN' ? "Tích hợp Ví Base & Solana Gateway" : "Integrate Base Wallet & Solana Gateway",
        description: lang === 'VN'
          ? "Phát triển cổng kết nối thanh toán hỗ trợ cả chuẩn EVM Base và phi EVM Solana đa chuỗi mượt mà."
          : "Develop seamless cross-chain payment gateway supporting EVM Base and non-EVM Solana standards.",
        image: "https://picsum.photos/seed/wallet-p3/500/280",
        budget: "800 USDC",
        role: "Freelancer"
      };
    }

    return {
      url,
      domain: 'cap2blockchain.com',
      title: lang === 'VN' ? "Dự án Freelance Blockchain Network" : "Freelance Blockchain Network Project",
      description: lang === 'VN' 
        ? "Cơ chế thanh toán ký quỹ bảo mật, an toàn tuyệt đối cho cả freelancer và khách hàng tuyển dụng." 
        : "Secure escrow payment framework, absolute safety for both freelancers and hiring clients.",
      image: "https://picsum.photos/seed/attached-link/500/280",
      budget: null,
      role: null
    };
  };

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isInitialMount = useRef(true);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const scrollToBottom = (smooth = true) => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto'
      });
    }
  };

  useEffect(() => {
    if (isInitialMount.current) {
      scrollToBottom(false);
      isInitialMount.current = false;
    } else {
      scrollToBottom(true);
    }
  }, [chatMessages, isTyping]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, []);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    
    const userMessageText = chatInput;
    const newMsg = {
      id: Date.now(),
      sender: 'me',
      text: userMessageText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      read: true,
      liked: false
    };

    setChatMessages(prev => [...prev, newMsg]);
    setChatInput('');

    // Clear any previous running reply timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Simulated interactive auto-reply from Huy for immersive UX
    setIsTyping(true);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      setChatMessages(prev => [
        ...prev,
        {
          id: Date.now() + 1,
          sender: 'huy',
          text: lang === 'VN' 
            ? 'Cảm ơn bạn! Mình sẽ kiểm tra lại và phản hồi sớm nhất nhé. Chúc bạn một ngày tốt lành!' 
            : 'Thank you! I will review it and get back to you as soon as possible. Have a great day!',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          read: true,
          liked: false
        }
      ]);
    }, 1500);
  };

  const t = {
    VN: {
      title: "Tin nhắn",
      inbox: "Hộp thư",
      archive: "Lưu trữ",
      searchPlaceholder: "Tìm kiếm tin nhắn...",
      online: "Online",
      typePlaceholder: "Nhập tin nhắn...",
      linkedProject: "Dự án liên kết",
      role: "Vai trò",
      client: "Khách hàng (Client)",
      freelancer: "Chuyên gia (Freelancer)",
      budget: "Ngân sách",
      status: "Trạng thái",
      switchProject: "Đổi dự án",
      viewDetails: "Xem chi tiết ký quỹ"
    },
    EN: {
      title: "Messages",
      inbox: "Inbox",
      archive: "Archive",
      searchPlaceholder: "Search messages...",
      online: "Online",
      typePlaceholder: "Type a message...",
      linkedProject: "Linked Project",
      role: "Role",
      client: "Client",
      freelancer: "Freelancer",
      budget: "Budget",
      status: "Status",
      switchProject: "Switch Project",
      viewDetails: "View Escrow Details"
    }
  }[lang];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-left">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {t.title}
          </h1>
        </div>

        {/* Filter tabs */}
        <div className="flex items-center gap-2 bg-white dark:bg-[#121824] p-1 rounded-xl border border-slate-200 dark:border-slate-800 self-start sm:self-auto shadow-sm">
          <button className="px-3.5 py-1.5 rounded-lg text-xs font-extrabold bg-[#0052FF] text-white shadow-sm cursor-pointer">
            {t.inbox}
          </button>
          <button className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
            {t.archive}
          </button>
        </div>
      </div>

      {/* Split list and box */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 rounded-3xl overflow-hidden bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 min-h-[600px] shadow-sm">
        
        {/* Contacts Column */}
        <div className="border-r border-slate-200 dark:border-slate-800 flex flex-col h-full bg-white dark:bg-[#121824]">
          {/* Search Contact bar */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800">
            <div className="relative">
              <Search className="w-4.5 h-4.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input 
                type="text" 
                placeholder={t.searchPlaceholder}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1C2534] text-xs font-bold outline-none text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#0052FF]/30"
              />
            </div>
          </div>

          {/* Contacts List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {[
              { id: 'huy', name: "Trần Quang Huy", msg: lang === 'VN' ? "Cảm ơn bạn! Mình đã nhận..." : "Thank you! I received...", time: "10:30 AM", active: true, online: true, unread: "2" },
              { id: 'linh', name: "Linh Nguyễn", msg: lang === 'VN' ? "Bạn: File thiết kế phiên bản mới..." : "You: New design version file...", time: lang === 'VN' ? "Hôm qua" : "Yesterday", active: false, online: false },
              { id: 'tech', name: "TechNova Team", msg: lang === 'VN' ? "Bạn: Ok, mình sẽ gửi bản cập nhật" : "You: Ok, I will send update", time: lang === 'VN' ? "2 ngày trước" : "2 days ago", active: false, online: false },
              { id: 'hoang', name: "Minh Hoàng", msg: lang === 'VN' ? "Cảm ơn bạn rất nhiều!" : "Thank you so much!", time: lang === 'VN' ? "3 ngày trước" : "3 days ago", active: false, online: false },
              { id: 'studio', name: "Design Studio", msg: lang === 'VN' ? "Bạn: Thời gian hợp như cũ nhé" : "You: Meeting time as before", time: lang === 'VN' ? "1 tuần trước" : "1 week ago", active: false, online: false }
            ].map((contact, idx) => (
              <div 
                key={idx}
                className={`p-4 flex items-start gap-3 cursor-pointer transition-colors ${
                  contact.active ? 'bg-[#0052FF]/5 border-l-4 border-[#0052FF]' : 'hover:bg-slate-50/50 dark:hover:bg-[#161D2E]'
                }`}
              >
                <div className="relative shrink-0">
                  <img 
                    src={`https://picsum.photos/seed/${contact.id}/80/80`} 
                    alt={contact.name}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                  {contact.online && (
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#121824]" />
                  )}
                </div>
                
                <div className="flex-1 min-w-0 text-left">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate font-sans">{contact.name}</h3>
                    <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 shrink-0">{contact.time}</span>
                  </div>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate mt-1 leading-normal">
                    {contact.msg}
                  </p>
                </div>

                {contact.unread && (
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#0052FF] text-white shrink-0 mt-1 font-mono">
                    {contact.unread}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Conversation Column */}
        <div className="lg:col-span-2 flex flex-col h-full bg-white dark:bg-[#121824]">
          {/* Active Chat Header */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="relative">
                <img 
                  src="https://picsum.photos/seed/huy/80/80" 
                  alt="Trần Quang Huy"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#121824]" />
              </div>
              <div className="text-left">
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 font-sans">Trần Quang Huy</h3>
                <span className="text-[10px] font-bold text-emerald-500">{t.online}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 text-slate-400 dark:text-slate-500">
              <button className="p-2 rounded-full hover:bg-slate-50 dark:hover:bg-[#1D2534] hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
                <Phone className="w-4 h-4" />
              </button>
              <button className="p-2 rounded-full hover:bg-slate-50 dark:hover:bg-[#1D2534] hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
                <Video className="w-4 h-4" />
              </button>
              <button className="p-2 rounded-full hover:bg-slate-50 dark:hover:bg-[#1D2534] hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
                <Info className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Linked Project Sub-Header */}
          <div className="relative px-4 py-3 bg-slate-50/80 dark:bg-[#151C2C] border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-left">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#0052FF]/10 text-[#0052FF] flex items-center justify-center shrink-0">
                <Briefcase className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {t.linkedProject}
                  </span>
                  <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-md uppercase tracking-wider ${
                    (projects.find(p => p.id === selectedProjectId) || projects[0]).role === 'client' 
                      ? 'bg-blue-500/15 text-[#0052FF] dark:text-blue-400' 
                      : 'bg-purple-500/15 text-purple-600 dark:text-purple-400'
                  }`}>
                    {t.role}: {(projects.find(p => p.id === selectedProjectId) || projects[0]).role === 'client' ? t.client : t.freelancer}
                  </span>
                </div>
                
                <div className="flex items-center gap-1.5 mt-0.5">
                  <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200 truncate max-w-[180px] sm:max-w-xs md:max-w-md">
                    {(projects.find(p => p.id === selectedProjectId) || projects[0]).title}
                  </h4>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="text-right hidden sm:block mr-2">
                <span className="text-[9px] font-bold text-slate-400 block leading-none mb-0.5">{t.budget}</span>
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">{(projects.find(p => p.id === selectedProjectId) || projects[0]).budget}</span>
              </div>
              <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${(projects.find(p => p.id === selectedProjectId) || projects[0]).statusColor}`}>
                {(projects.find(p => p.id === selectedProjectId) || projects[0]).status}
              </span>

              {/* Toggle Switch Dropdown */}
              <div className="relative">
                <button 
                  type="button"
                  onClick={() => setShowProjectDropdown(!showProjectDropdown)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#2A374E] transition-colors cursor-pointer"
                >
                  <Layers className="w-3 h-3 text-[#0052FF]" />
                  <span>{t.switchProject}</span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${showProjectDropdown ? 'rotate-180' : ''}`} />
                </button>

                {showProjectDropdown && (
                  <div className="absolute right-0 mt-1 w-72 bg-white dark:bg-[#182235] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-20 overflow-hidden text-left divide-y divide-slate-100 dark:divide-slate-800 animate-in fade-in slide-in-from-top-1">
                    <div className="p-2.5 bg-slate-50 dark:bg-[#1E293B]/50 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider px-3">
                      {lang === 'VN' ? "Chọn dự án cùng Trần Quang Huy" : "Select Project with Trần Quang Huy"}
                    </div>
                    {projects.map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => {
                          setSelectedProjectId(proj.id);
                          setShowProjectDropdown(false);
                          
                          setChatMessages(prev => [
                            ...prev,
                            {
                              id: Date.now(),
                              sender: 'system',
                              text: lang === 'VN'
                                ? `[Hệ thống] Đã liên kết dự án: "${proj.title}"`
                                : `[System] Linked project: "${proj.title}"`,
                              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                            }
                          ]);
                        }}
                        className={`w-full p-3 flex flex-col gap-1 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#1E293B] ${
                          proj.id === selectedProjectId ? 'bg-[#0052FF]/5 dark:bg-[#0052FF]/10' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 line-clamp-1">
                            {proj.title}
                          </span>
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                            proj.role === 'client' ? 'bg-blue-500/10 text-blue-500' : 'bg-purple-500/10 text-purple-500'
                          }`}>
                            {proj.role === 'client' ? 'Client' : 'Freelancer'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>{proj.budget}</span>
                          <span className="font-bold">{proj.status}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Messages Body */}
          <div ref={messagesContainerRef} className="flex-1 p-6 space-y-4 overflow-y-auto bg-slate-50/40 dark:bg-[#10141F]">
            {chatMessages.map((msg) => {
              if (msg.sender === 'system') {
                return (
                  <div key={msg.id} className="flex justify-center my-3">
                    <div className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500 dark:text-slate-400 border border-slate-200/50 dark:border-slate-700/50 shadow-sm max-w-[90%] text-center">
                      {msg.text}
                    </div>
                  </div>
                );
              }
              const isMe = msg.sender === 'me';
              const preview = getLinkPreviewData(msg.text);
              return (
                <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-end gap-2 max-w-[80%]">
                    {!isMe && (
                      <img 
                        src="https://picsum.photos/seed/huy/80/80" 
                        alt="" 
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover shrink-0 mb-1 border border-slate-200 dark:border-slate-800"
                      />
                    )}
                    
                    <div className={`relative flex flex-col ${isMe ? 'items-end' : 'items-start'} max-w-full`}>
                      <div className={`p-3 rounded-2xl text-xs font-bold leading-relaxed text-left shadow-sm ${
                        isMe 
                          ? 'bg-[#0052FF] text-white rounded-br-none' 
                          : 'bg-white dark:bg-[#1C2534] text-slate-800 dark:text-slate-100 rounded-bl-none border border-slate-100 dark:border-slate-700/50'
                      }`}>
                        {msg.text}
                      </div>

                      {/* Render Link Preview Card (Facebook/TikTok style) if there's a link */}
                      {preview && (
                        <a 
                          href={preview.url} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="mt-1.5 block w-[250px] sm:w-[280px] max-w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] shadow-sm hover:shadow-md transition-all duration-300 transform hover:-translate-y-0.5 active:scale-[0.98] group cursor-pointer text-left"
                        >
                          {/* Rich OG Cover Image (Compact & modern) */}
                          <div className="relative h-20 sm:h-24 w-full overflow-hidden bg-slate-100 dark:bg-slate-800 border-b border-slate-150 dark:border-slate-800">
                            <img 
                              src={preview.image} 
                              alt={preview.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            <div className="absolute inset-0 bg-black/5 group-hover:bg-black/0 transition-colors" />
                            <div className="absolute top-1.5 right-1.5 bg-black/60 backdrop-blur-md rounded px-1 py-0.5 text-[7px] font-extrabold text-white flex items-center gap-0.5 uppercase tracking-wider">
                              <Link className="w-2 h-2 text-blue-400" />
                              <span>Preview</span>
                            </div>
                          </div>

                          {/* Preview Details - Highly compact */}
                          <div className="p-2.5">
                            <div className="flex items-center gap-1 text-[8px] font-bold text-[#0052FF] dark:text-blue-400 uppercase tracking-wider">
                              <Globe className="w-2.5 h-2.5" />
                              <span>{preview.domain}</span>
                            </div>
                            
                            <h4 className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100 mt-1 line-clamp-1 group-hover:text-[#0052FF] dark:group-hover:text-blue-400 transition-colors leading-snug">
                              {preview.title}
                            </h4>
                            
                            <p className="text-[9.5px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                              {preview.description}
                            </p>

                            {/* Additional metadata info (Budget, Role) if available */}
                            {preview.budget && (
                              <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-[#2D3748] flex items-center justify-between text-[9px] font-bold">
                                <span className="text-slate-400">
                                  {lang === 'VN' ? "Ngân sách:" : "Budget:"} <strong className="text-slate-700 dark:text-slate-200">{preview.budget}</strong>
                                </span>
                                <span className="text-[#0052FF] dark:text-blue-400 flex items-center gap-0.5 font-extrabold text-[8.5px] uppercase tracking-wider group-hover:underline">
                                  <span>{lang === 'VN' ? "Xem dự án" : "View Project"}</span>
                                  <ExternalLink className="w-2 h-2" />
                                </span>
                              </div>
                            )}
                          </div>
                        </a>
                      )}
                    </div>
                  </div>
                  <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 mt-1 mx-9">
                    {msg.time} {isMe && '✓✓'}
                  </span>
                </div>
              );
            })}

            {isTyping && (
              <div className="flex items-end gap-2 max-w-[80%]">
                <img 
                  src="https://picsum.photos/seed/huy/80/80" 
                  alt="" 
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover shrink-0 mb-1 border border-slate-200 dark:border-slate-800"
                />
                <div className="bg-white dark:bg-[#1C2534] text-slate-500 p-3 rounded-2xl rounded-bl-none text-xs font-bold shadow-sm border border-slate-100 dark:border-slate-700/50 flex items-center gap-1.5 py-4 px-4.5">
                  <span className="w-2 h-2 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
          </div>

          {/* Chat Input form */}
          <form onSubmit={handleSendMessage} className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <button type="button" className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <Paperclip className="w-4.5 h-4.5" />
            </button>
            <button type="button" className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <Smile className="w-4.5 h-4.5" />
            </button>
            
            <input 
              type="text" 
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={t.typePlaceholder}
              className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold outline-none text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#0052FF]/30"
            />

            <button 
              type="submit" 
              className="p-2.5 bg-[#0052FF] hover:bg-[#0042D0] text-white rounded-xl shadow-md shadow-[#0052FF]/10 transition-transform active:scale-90 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
