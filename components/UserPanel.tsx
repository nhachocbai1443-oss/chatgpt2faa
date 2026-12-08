import React, { useState, useEffect } from 'react';
import { User } from '../types';
import * as Storage from '../services/storage';
import { generateToken, syncTime, getSyncedTime } from '../services/totpService';
import { LogOut, User as UserIcon, CheckCircle, RefreshCw, Clock, AlertTriangle, ArrowRightLeft } from 'lucide-react';

interface UserPanelProps {
  user: User;
  onLogout: () => void;
}

export const UserPanel: React.FC<UserPanelProps> = ({ user, onLogout }) => {
  const [showWindow, setShowWindow] = useState(false); // Toggle hiển thị mã Trước/Sau
  const [isSyncing, setIsSyncing] = useState(false);
  const [isNtpActive, setIsNtpActive] = useState(false);
  
  // --- States cho mã ---
  const [defaultCode, setDefaultCode] = useState<string>('------');
  const [defaultTimer, setDefaultTimer] = useState<number>(0);
  
  // Window codes
  const [prevCode, setPrevCode] = useState('------');
  const [nextCode, setNextCode] = useState('------');

  // Hết hạn trong lúc đang mở web: true = dừng sinh mã, hiện màn hình hết hạn
  const [expired, setExpired] = useState(false);

  // Hỏi lại database xem user còn sống không (hết hạn/bị xóa thì dừng sinh mã).
  // Chỉ tin kết quả chắc chắn: không kiểm tra được (mất mạng...) thì bỏ qua
  // lần này, để lần sau kiểm tra lại — tránh đá nhầm user đang dùng bình thường.
  const validateSession = async () => {
    const fresh = await Storage.getUserById(user.id);
    if (fresh === undefined) return;
    if (!fresh || Storage.isUserExpired(fresh)) {
      setExpired(true);
    }
  };

  // Kiểm tra lúc mở trang + mỗi 60 giây trong lúc đang mở.
  // (Mã 2FA sinh hoàn toàn ở máy khách nên không có bước này thì user hết hạn
  // vẫn lấy mã được mãi — xem validateSession ở trên.)
  useEffect(() => {
    validateSession();
    const timer = setInterval(() => { validateSession(); }, 60000);
    return () => clearInterval(timer);
  }, []);

  // Tự động đồng bộ giờ chuẩn ngay khi vào trang
  useEffect(() => {
    handleSync();
  }, []);

  const handleSync = async () => {
    setIsSyncing(true);
    const success = await syncTime();
    setIsNtpActive(success);
    updateTick(); 
    setTimeout(() => setIsSyncing(false), 500);
  };

  const updateTick = () => {
    // Đã hết hạn thì dừng sinh mã ngay (kể cả mã Trước/Sau)
    if (expired) return;
    const now = getSyncedTime();
    const period = 30000; // 30s

    // 1. Mã hiện tại (Window 0)
    const data = generateToken(user.secret, now);
    if (data.isValid) {
      setDefaultCode(data.token);
      setDefaultTimer(data.remaining);
    } else {
      setDefaultCode('ERROR');
    }

    // 2. Tính mã Window ±1 (nếu đang hiển thị)
    if (showWindow) {
      const prev = generateToken(user.secret, now - period);
      const next = generateToken(user.secret, now + period);
      setPrevCode(prev.isValid ? prev.token : '---');
      setNextCode(next.isValid ? next.token : '---');
    }
  };

  useEffect(() => {
    updateTick();
    const interval = setInterval(updateTick, 1000);
    return () => clearInterval(interval);
  }, [user.secret, showWindow, expired]);

  const copyCode = (code: string) => {
     if (code && code !== '------' && code !== 'ERROR') {
        navigator.clipboard.writeText(code);
     }
  };

  // Hết hạn trong lúc đang mở web: dừng sinh mã, báo rõ lý do, về trang đăng nhập
  if (expired) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4 relative overflow-hidden">
        <div className="absolute top-[-20%] left-[-10%] w-[500px] h-[500px] bg-rose-500/10 rounded-full blur-[100px]" />
        <div className="w-full max-w-md relative z-10">
          <div className="bg-slate-800/50 backdrop-blur-lg border border-slate-700/50 p-8 rounded-3xl shadow-2xl text-center">
            <div className="w-16 h-16 bg-rose-500/15 border border-rose-500/30 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-8 h-8 text-rose-400" />
            </div>
            <h1 className="text-2xl font-bold text-white mb-2">Tài khoản đã hết hạn</h1>
            <p className="text-slate-400 text-sm mb-6">
              Tài khoản <span className="text-slate-200 font-medium">{user.username}</span> đã tới giờ hết hạn
              và không lấy mã được nữa. Liên hệ admin để được cấp lại quyền truy cập.
            </p>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white font-bold px-6 py-3 rounded-xl shadow-lg shadow-indigo-500/25 transition-all"
            >
              <LogOut className="w-5 h-5" /> Về trang đăng nhập
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Background Ambience */}
      <div className="absolute top-[-20%] left-[-10%] w-[500px] h-[500px] bg-indigo-500/10 rounded-full blur-[100px]" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[100px]" />

      <div className="w-full max-w-md relative z-10 space-y-6">
        
        {/* Header */}
        <div className="flex justify-between items-center px-2">
             <div className="flex items-center gap-3">
               <div className="p-2 bg-slate-800 rounded-lg border border-slate-700 shadow-md">
                 <UserIcon className="w-5 h-5 text-indigo-400" />
               </div>
               <div>
                 <h1 className="text-lg font-bold text-white tracking-wide">{user.username}</h1>
                 <div className="flex items-center gap-1.5">
                    {isNtpActive ? (
                        <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-mono font-medium bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                            <Clock className="w-3 h-3" /> NTP SYNCED
                        </span>
                    ) : (
                        <span className="flex items-center gap-1 text-[10px] text-amber-400 font-mono font-medium bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 animate-pulse">
                            <AlertTriangle className="w-3 h-3" /> LOCAL TIME
                        </span>
                    )}
                 </div>
               </div>
             </div>
             <button 
              onClick={onLogout}
              className="px-3 py-1.5 bg-slate-800 hover:bg-rose-500/10 hover:text-rose-400 text-slate-400 rounded-lg transition-all text-xs font-medium border border-slate-700 hover:border-rose-500/30 flex items-center gap-2"
             >
               <LogOut className="w-3 h-3" /> Thoát
             </button>
        </div>

        {/* --- MAIN CARD --- */}
        <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl shadow-2xl border border-indigo-500/30 overflow-hidden relative">
           <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 opacity-50"></div>
           
           <div className="p-6 space-y-6">
              
              {/* Display Code */}
              <div className="flex flex-col items-center animate-fade-in relative pt-2">
                 <div className="text-[10px] font-bold text-indigo-400 tracking-[0.2em] uppercase mb-2 flex items-center gap-2">
                   <CheckCircle className="w-3 h-3" /> Mã 2FA (Hiện tại)
                 </div>
                 
                 <div className="relative group cursor-pointer" onClick={() => copyCode(defaultCode)} title="Nhấn để sao chép">
                    <div className="text-6xl md:text-7xl font-mono font-bold text-white tracking-widest drop-shadow-[0_0_25px_rgba(99,102,241,0.3)] transition-all group-hover:scale-105 group-active:scale-95 select-none">
                      {defaultCode}
                    </div>
                 </div>

                 {/* Timer */}
                 <div className="w-full max-w-[200px] h-1.5 bg-slate-800 rounded-full mt-6 overflow-hidden">
                    <div 
                      className={`h-full transition-all duration-1000 ease-linear ${defaultTimer > 5 ? 'bg-indigo-500 shadow-[0_0_10px_rgba(99,102,241,0.8)]' : 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.8)]'}`}
                      style={{ width: `${(defaultTimer / 30) * 100}%` }}
                    />
                 </div>
                 
                 <div className="w-full flex justify-between items-center mt-4 px-4">
                     <div className="text-xs font-mono text-slate-500">
                        Đổi sau: <span className="text-slate-300">{defaultTimer}s</span>
                     </div>
                     
                     <div className="flex gap-2">
                         <button 
                            onClick={() => setShowWindow(!showWindow)}
                            className={`text-[10px] flex items-center gap-1 px-2 py-1 rounded transition-all border ${showWindow ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30' : 'bg-slate-800 text-slate-500 border-slate-700'}`}
                            title="Hiện mã Trước/Sau (Window ±1)"
                         >
                            <ArrowRightLeft className="w-3 h-3" /> ±1
                         </button>
                         <button 
                            onClick={handleSync}
                            disabled={isSyncing}
                            className={`text-[10px] flex items-center gap-1.5 px-2 py-1 rounded transition-all ${isSyncing ? 'text-indigo-400' : 'text-slate-500 hover:text-slate-300'}`}
                            title="Force Re-Sync"
                         >
                            <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} /> 
                         </button>
                     </div>
                 </div>
              </div>
              
              {/* Window Mode Display */}
              {showWindow && (
                  <div className="mt-4 pt-4 border-t border-slate-700/50 grid grid-cols-2 gap-4 animate-fade-in">
                      <div className="text-center group cursor-pointer" onClick={() => copyCode(prevCode)}>
                          <div className="text-[10px] text-slate-500 uppercase mb-1">Trước (-30s)</div>
                          <div className="text-xl font-mono text-slate-400 group-hover:text-white font-bold">{prevCode}</div>
                      </div>
                      <div className="text-center group cursor-pointer" onClick={() => copyCode(nextCode)}>
                          <div className="text-[10px] text-slate-500 uppercase mb-1">Sau (+30s)</div>
                          <div className="text-xl font-mono text-slate-400 group-hover:text-white font-bold">{nextCode}</div>
                      </div>
                  </div>
              )}
           </div>
        </div>

      </div>
    </div>
  );
};