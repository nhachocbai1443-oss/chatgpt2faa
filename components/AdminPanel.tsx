import React, { useState, useEffect, useRef } from 'react';
import { User, DeletedUser } from '../types';
import * as Storage from '../services/storage';
import { UserPlus, Save, Trash2, Key, Search, Shield, ShieldPlus, LogOut, Download, Upload, RefreshCw, Database, AlertTriangle, QrCode, Copy, Link2, Clock, History } from 'lucide-react';
import jsQR from 'jsqr';

// --- Hiển thị ngày giờ (giờ địa phương, dạng 24h) ---
const formatDateTime = (ms: number | null | undefined): string => {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
};

// Đổi epoch ms sang giá trị cho ô <input type="datetime-local"> (giờ địa phương)
const toInputValue = (ms: number | null | undefined): string => {
  if (!ms) return '';
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// Đổi giá trị ô datetime-local sang epoch ms (null khi để trống)
const fromInputValue = (value: string): number | null => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
};

// Còn bao lâu thì hết hạn (VD: "còn 3 ngày", "còn 2 giờ", "đã hết hạn")
const remainingText = (expiresAt: number | null | undefined, now: number): string => {
  if (!expiresAt) return 'Không giới hạn';
  const diff = expiresAt - now;
  if (diff <= 0) return 'Đã hết hạn';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `Còn ${mins} phút`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Còn ${hours} giờ`;
  return `Còn ${Math.floor(hours / 24)} ngày`;
};

interface AdminPanelProps {
  currentUser: User;
  onLogout: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ currentUser, onLogout }) => {
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newSecret, setNewSecret] = useState('');
  const [newExpiresAt, setNewExpiresAt] = useState('');
  const [newSubAdminName, setNewSubAdminName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSecretValue, setEditSecretValue] = useState('');
  const [editExpiresAt, setEditExpiresAt] = useState('');
  const [deletedUsers, setDeletedUsers] = useState<DeletedUser[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [msg, setMsg] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Refs for file inputs
  const backupInputRef = useRef<HTMLInputElement>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);

  const me = currentUser;
  const iAmRoot = Storage.isRootAdmin(me);

  // --- PHÂN QUYỀN CÁCH LY ---
  // Mỗi admin (kể cả admin gốc) chỉ thấy các user thường do chính mình tạo.
  // User cũ chưa có createdBy được tính là của admin gốc.
  const users = allUsers.filter(u => !u.isAdmin && Storage.ownerIdOf(u) === me.id);

  // Danh sách admin phụ — chỉ admin gốc mới quản lý được mục này
  const subAdmins = iAmRoot
    ? allUsers.filter(u => u.isAdmin && u.id !== me.id && !Storage.isRootAdmin(u))
    : [];

  // Số user mà mỗi admin phụ đang quản lý (chỉ để hiển thị cho admin gốc)
  const countUsersOf = (adminId: string) =>
    allUsers.filter(u => !u.isAdmin && u.createdBy === adminId).length;

  // --- LINK CỔNG RIÊNG ---
  // Admin gốc dùng link gốc; mỗi admin phụ có link /<username> của riêng mình.
  // User chỉ đăng nhập được ở cổng của admin đã tạo ra mình nên không lo trùng tên.
  const siteBase = `${window.location.origin}/chatgpt2faa/`;
  // Link cổng dùng MÃ NGẪU NHIÊN (portalSlug), không dùng username để tránh lộ tên admin.
  // Admin phụ cũ chưa có mã thì tạm hiện link tên trong lúc chờ được cấp mã tự động.
  const portalLinkOf = (admin: User) =>
    Storage.isRootAdmin(admin) ? siteBase : `${siteBase}${admin.portalSlug || admin.username}`;
  const myPortalLink = portalLinkOf(me);

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setMsg({ type: 'success', text: 'Đã sao chép link cổng' });
    } catch {
      setMsg({ type: 'error', text: 'Không sao chép tự động được, hãy bôi đen link rồi copy thủ công' });
    }
  };

  // Tải danh sách user đã xóa của chính admin đang đăng nhập
  const refreshDeletedUsers = async () => {
    setDeletedUsers(await Storage.getDeletedUsers(me.id));
  };

  useEffect(() => {
    refreshUsers();
    refreshDeletedUsers();
  }, []);

  // --- TỰ ĐỘNG XÓA USER HẾT HẠN ---
  // Web chạy trên GitHub Pages nên không có server chạy 24/7: việc xóa diễn ra
  // lần đầu trang quản trị được mở sau giờ hết hạn, và cứ mỗi phút trong lúc
  // trang đang mở (kể cả khi admin không bấm gì). User hết hạn thì dù chưa
  // bị xóa cũng đã bị chặn đăng nhập ở App.tsx.
  useEffect(() => {
    const runPurge = async () => {
      try {
        const result = await Storage.purgeExpiredUsers(me.id);
        if (result.deleted.length > 0) {
          setMsg({
            type: 'success',
            text: `Đã tự động xóa ${result.deleted.length} user hết hạn: ${result.deleted.join(', ')}${result.historyMissed > 0 ? ' (chưa lưu được vào lịch sử — chạy file SQL tạo bảng deleted_users để lần sau lưu được)' : ''}`,
          });
          await refreshUsers();
          await refreshDeletedUsers();
        }
      } catch {
        /* bỏ qua, lần sau thử lại */
      }
    };
    const first = window.setTimeout(runPurge, 2000);
    const timer = window.setInterval(() => {
      setNow(Date.now());
      void runPurge();
    }, 60000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);

  const refreshUsers = async () => {
    setIsLoading(true);
    try {
      let data = await Storage.getStoredUsers();
      // Admin gốc: tự cấp mã link ngẫu nhiên cho admin phụ nào chưa có
      // (admin phụ tạo từ bản trước, khi link còn dùng username)
      if (iAmRoot) {
        const missing = data.filter(u => u.isAdmin && !Storage.isRootAdmin(u) && !u.portalSlug);
        if (missing.length > 0) {
          for (const sub of missing) {
            try { await Storage.assignPortalSlug(sub.id); } catch { /* bỏ qua, lần tải sau sẽ thử lại */ }
          }
          data = await Storage.getStoredUsers();
        }
      }
      setAllUsers(data);
    } catch (e) {
      setMsg({ type: 'error', text: 'Lỗi kết nối Database' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername || !newSecret) {
      setMsg({ type: 'error', text: 'Thiếu thông tin Username hoặc Secret' });
      return;
    }
    const expiresAt = fromInputValue(newExpiresAt);
    if (newExpiresAt && expiresAt === null) {
      setMsg({ type: 'error', text: 'Ngày giờ hết hạn không hợp lệ' });
      return;
    }
    if (expiresAt !== null && expiresAt <= Date.now()) {
      setMsg({ type: 'error', text: 'Ngày giờ hết hạn phải ở tương lai' });
      return;
    }

    setIsLoading(true);
    try {
      await Storage.createUser(newUsername, newSecret, me.id, expiresAt);
      setNewUsername('');
      setNewSecret('');
      setNewExpiresAt('');
      setMsg({ type: 'success', text: expiresAt ? 'Đã thêm user mới (sẽ tự xóa khi hết hạn)' : 'Đã thêm user mới' });
      await refreshUsers();
    } catch (error: any) {
      setMsg({ type: 'error', text: error.message || 'Lỗi khi tạo user' });
      setIsLoading(false);
    }
  };

  const handleCreateSubAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubAdminName.trim()) {
      setMsg({ type: 'error', text: 'Chưa nhập username cho admin phụ' });
      return;
    }

    setIsLoading(true);
    try {
      const createdName = newSubAdminName.trim();
      const created = await Storage.createSubAdmin(createdName, me.id);
      setNewSubAdminName('');
      setMsg({ type: 'success', text: `Đã thêm admin phụ. Link cổng riêng của họ: ${siteBase}${created.portalSlug ?? createdName} — gửi link này cho họ, họ và user của họ đăng nhập tại đó.` });
      await refreshUsers();
    } catch (error: any) {
      setMsg({ type: 'error', text: error.message || 'Lỗi khi tạo admin phụ' });
      setIsLoading(false);
    }
  };

  const handleDeleteSubAdmin = async (e: React.MouseEvent, sub: User) => {
    e.stopPropagation();
    e.preventDefault();

    const owned = countUsersOf(sub.id);
    if (owned > 0) {
      setMsg({
        type: 'error',
        text: `Chưa xóa được: admin phụ "${sub.username}" đang quản lý ${owned} user. Vì dữ liệu cách ly hoàn toàn, hãy để họ tự xóa/chuyển hết user của họ trước, nếu không các user đó sẽ không còn ai quản lý.`
      });
      return;
    }

    if (!window.confirm(`Xác nhận xóa admin phụ "${sub.username}"?`)) return;

    setIsLoading(true);
    try {
      await Storage.deleteUser(sub.id);
      await refreshUsers();
      setMsg({ type: 'success', text: 'Đã xóa admin phụ' });
    } catch (error: any) {
      setMsg({ type: 'error', text: 'Lỗi xóa admin phụ: ' + error.message });
      setIsLoading(false);
    }
  };

  // Đổi mã link cổng cho admin phụ (link cũ ngừng hoạt động ngay)
  const handleRegenerateSlug = async (sub: User) => {
    if (!window.confirm(`Đổi link cổng của admin phụ "${sub.username}"? Link cũ sẽ ngừng hoạt động ngay, user của họ phải dùng link mới.`)) return;

    setIsLoading(true);
    try {
      await Storage.assignPortalSlug(sub.id);
      await refreshUsers();
      setMsg({ type: 'success', text: `Đã đổi link cổng mới cho admin phụ "${sub.username}"` });
    } catch (error: any) {
      setMsg({ type: 'error', text: 'Lỗi đổi link: ' + (error.message || 'Thử lại sau') });
      setIsLoading(false);
    }
  };

  const startEditing = (user: User) => {
    setEditingId(user.id);
    setEditSecretValue(user.secret);
    setEditExpiresAt(toInputValue(user.expiresAt));
  };

  const saveEdit = async (id: string) => {
    if (!editSecretValue.trim()) return;
    const expiresAt = fromInputValue(editExpiresAt);
    if (editExpiresAt && expiresAt === null) {
      setMsg({ type: 'error', text: 'Ngày giờ hết hạn không hợp lệ' });
      return;
    }
    if (expiresAt !== null && expiresAt <= Date.now()) {
      setMsg({ type: 'error', text: 'Ngày giờ hết hạn phải ở tương lai (muốn xóa luôn thì dùng nút xóa)' });
      return;
    }
    setIsLoading(true);
    try {
      await Storage.updateUserSecret(id, editSecretValue);
      await Storage.updateUserExpiry(id, expiresAt);
      setEditingId(null);
      setEditSecretValue('');
      setEditExpiresAt('');
      setMsg({ type: 'success', text: 'Đã cập nhật Secret và ngày giờ hết hạn' });
      await refreshUsers();
    } catch (error: any) {
       setMsg({ type: 'error', text: 'Lỗi sửa: ' + (error.message || 'Kiểm tra quyền Database') });
       setIsLoading(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, userToDelete: User) => {
    e.stopPropagation();
    e.preventDefault();

    // Cập nhật thông báo phản ánh chiến lược xóa mới
    if(!window.confirm(`Xác nhận xóa user "${userToDelete.username}"? (Hệ thống sẽ thử xóa vĩnh viễn khỏi Database, nếu không được sẽ chuyển vào thùng rác)`)) return;

    setIsLoading(true);

    try {
      // Ghi vào lịch sử user đã xóa TRƯỚC khi xóa (xóa xong là hết dữ liệu để ghi)
      await Storage.recordDeletedUser(userToDelete, 'manual', me.id);
      // Gọi hàm xóa (tự động xử lý Hard/Soft delete)
      await Storage.deleteUser(userToDelete.id);

      // Tải lại danh sách
      await refreshUsers();
      await refreshDeletedUsers();

      setMsg({ type: 'success', text: 'Đã xóa user thành công' });
    } catch (error: any) {
      console.error("Delete failed", error);
      setMsg({ type: 'error', text: 'Lỗi xóa: ' + error.message });
      setIsLoading(false);
    }
  };

  // Dọn toàn bộ lịch sử user đã xóa của chính admin đang đăng nhập
  const handleClearDeletedHistory = async () => {
    if (deletedUsers.length === 0) return;
    if (!window.confirm('Xóa toàn bộ lịch sử user đã xóa? (Chỉ xóa danh sách hiển thị, không ảnh hưởng user đang dùng)')) return;
    setIsLoading(true);
    try {
      await Storage.clearDeletedUsers(me.id);
      await refreshDeletedUsers();
      setMsg({ type: 'success', text: 'Đã dọn lịch sử user đã xóa' });
    } catch (error: any) {
      setMsg({ type: 'error', text: 'Lỗi dọn lịch sử: ' + (error.message || 'Thử lại sau') });
    } finally {
      setIsLoading(false);
    }
  };

  const handleBackup = () => {
    // Backup theo đúng phạm vi dữ liệu người đang đăng nhập được quản lý:
    // admin gốc có thêm danh sách tài khoản admin phụ, admin phụ chỉ có user của mình.
    const backupData = iAmRoot ? [...users, ...subAdmins] : users;
    const dataStr = JSON.stringify(backupData, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `backup_users_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const triggerRestore = () => backupInputRef.current?.click();

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result as string;
      setIsLoading(true);
      const success = await Storage.importUsers(content, me);
      if (success) {
        setMsg({ type: 'success', text: 'Import dữ liệu thành công' });
        await refreshUsers();
      } else {
        setMsg({ type: 'error', text: 'Import thất bại' });
        setIsLoading(false);
      }
      if (backupInputRef.current) backupInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  // --- Logic xử lý ảnh QR ---
  const handleQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = img.width;
        canvas.height = img.height;
        context.drawImage(img, 0, 0);
        const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);

        if (code) {
          try {
            // Cố gắng parse URL dạng otpauth://totp/...?secret=XYZ
            const url = new URL(code.data);
            const secret = url.searchParams.get('secret');
            if (secret) {
              setNewSecret(secret); // Tự động điền vào ô input
              setMsg({ type: 'success', text: 'Đã trích xuất Secret Key từ ảnh QR!' });
            } else {
               setMsg({ type: 'error', text: 'Không tìm thấy tham số secret trong mã QR' });
            }
          } catch (err) {
            // Fallback: Nếu QR chứa text thuần là secret
            if (code.data.length > 10) {
               setNewSecret(code.data);
               setMsg({ type: 'success', text: 'Đã lấy dữ liệu từ QR (Raw text)' });
            } else {
               setMsg({ type: 'error', text: 'Mã QR không đúng định dạng 2FA' });
            }
          }
        } else {
          setMsg({ type: 'error', text: 'Không đọc được mã QR từ ảnh này' });
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);

    // Reset input để chọn lại file cũ được
    if (qrInputRef.current) qrInputRef.current.value = '';
  };

  const filteredUsers = users
    .filter(u => u.username.toLowerCase().includes(searchTerm.toLowerCase()))
    .sort((a, b) => a.secret.localeCompare(b.secret));

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-8">

        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-800 p-6 rounded-2xl shadow-lg border border-slate-700">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-indigo-500/20 rounded-xl">
              <Database className="w-8 h-8 text-indigo-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">
                Quản Trị Hệ Thống
              </h1>
              <p className="text-slate-400 text-sm">
                Supabase Connected · Đăng nhập: <span className="text-slate-200 font-medium">{me.username}</span>
                <span className={`ml-2 px-2 py-0.5 rounded-full text-[11px] font-semibold ${iAmRoot ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30' : 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/30'}`}>
                  {iAmRoot ? 'Admin gốc' : 'Admin phụ'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isLoading && <RefreshCw className="w-5 h-5 animate-spin text-indigo-400 mr-2" />}

            <button onClick={handleBackup} disabled={isLoading} className="btn-icon bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded-lg flex gap-2 items-center text-sm border border-slate-600">
              <Download className="w-4 h-4 text-emerald-400" /> Backup
            </button>

            <button onClick={triggerRestore} disabled={isLoading} className="btn-icon bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded-lg flex gap-2 items-center text-sm border border-slate-600">
              <Upload className="w-4 h-4 text-blue-400" /> Restore
            </button>
            <input type="file" ref={backupInputRef} onChange={handleRestoreFile} accept=".json" className="hidden" />

            <div className="h-6 w-px bg-slate-600 mx-2"></div>

            <button onClick={onLogout} className="flex items-center gap-2 px-4 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-lg border border-rose-500/20 text-sm font-medium">
              <LogOut className="w-4 h-4" /> Thoát
            </button>
          </div>
        </div>

        {/* Message Alert */}
        {msg && (
          <div className={`p-4 rounded-lg flex justify-between items-center border ${msg.type === 'success' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border-rose-500/20'}`}>
            <span className="flex items-center gap-2">
              {msg.type === 'error' && <AlertTriangle className="w-5 h-5" />}
              {msg.text}
            </span>
            <button onClick={() => setMsg(null)} className="hover:opacity-75 font-bold">✕</button>
          </div>
        )}

        {/* Link cổng của người đang đăng nhập */}
        <div className="flex flex-col md:flex-row md:items-center gap-3 bg-slate-800 p-4 rounded-2xl shadow-lg border border-slate-700">
          <div className="flex items-center gap-2 text-slate-300 text-sm font-medium whitespace-nowrap">
            <Link2 className="w-4 h-4 text-cyan-400" /> Link cổng của bạn:
          </div>
          <code className="flex-1 bg-slate-900/60 border border-slate-700/60 rounded-lg px-3 py-2 font-mono text-sm text-cyan-300 truncate" title={myPortalLink}>
            {myPortalLink}
          </code>
          <button
            onClick={() => copyLink(myPortalLink)}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg border border-slate-600 text-sm font-medium whitespace-nowrap"
          >
            <Copy className="w-4 h-4" /> Sao chép
          </button>
          <p className="text-xs text-slate-500 md:max-w-xs">
            {iAmRoot
              ? 'User của bạn đăng nhập ở link gốc này. Mỗi admin phụ có link riêng theo tên của họ ở mục Admin Phụ.'
              : 'Gửi link này cho user của bạn: họ đăng nhập tại đây và chỉ thuộc quyền quản lý của bạn, trùng tên với user của admin khác cũng không sao.'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

          {/* Cột trái: Form tạo user + (chỉ admin gốc) quản lý admin phụ */}
          <div className="lg:col-span-1 space-y-8">
            <div className="bg-slate-800 rounded-2xl p-6 shadow-lg border border-slate-700 lg:sticky lg:top-8">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2 text-white">
                <UserPlus className="w-5 h-5 text-indigo-400" /> Thêm User
              </h2>
              <form onSubmit={handleCreateUser} className="space-y-4">
                <div>
                  <label className="text-xs font-medium text-slate-400 block mb-1">Username</label>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    disabled={isLoading}
                    className="w-full bg-slate-900 border border-slate-600 rounded-lg px-4 py-2 focus:border-indigo-500 outline-none text-white"
                    placeholder="VD: user1"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-400 block mb-1">Secret Key (Nhập hoặc quét QR)</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newSecret}
                      onChange={(e) => setNewSecret(e.target.value)}
                      disabled={isLoading}
                      className="flex-1 bg-slate-900 border border-slate-600 rounded-lg px-4 py-2 focus:border-indigo-500 outline-none font-mono text-sm text-white"
                      placeholder="JBSWY3..."
                    />

                    {/* Nút Scan QR */}
                    <button
                      type="button"
                      onClick={() => qrInputRef.current?.click()}
                      className="p-2 bg-slate-700 hover:bg-indigo-600 text-slate-300 hover:text-white rounded-lg transition-colors border border-slate-600"
                      title="Quét mã QR từ ảnh"
                    >
                      <QrCode className="w-5 h-5" />
                    </button>
                    <input
                      type="file"
                      ref={qrInputRef}
                      onChange={handleQrUpload}
                      accept="image/*"
                      className="hidden"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-400 block mb-1">Hết hạn lúc (không bắt buộc)</label>
                  <input
                    type="datetime-local"
                    value={newExpiresAt}
                    onChange={(e) => setNewExpiresAt(e.target.value)}
                    disabled={isLoading}
                    className="w-full bg-slate-900 border border-slate-600 rounded-lg px-4 py-2 focus:border-indigo-500 outline-none text-white [color-scheme:dark]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Tới giờ này user sẽ tự động bị xóa khỏi database (cả username lẫn key).
                    Để trống là dùng vĩnh viễn như trước.
                  </p>
                </div>
                <button type="submit" disabled={isLoading} className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-medium py-2 rounded-lg transition-all shadow-lg shadow-indigo-500/20 flex justify-center items-center gap-2">
                  {isLoading ? 'Đang xử lý...' : 'Tạo User'}
                </button>
              </form>
            </div>

            {/* Quản lý Admin phụ — chỉ admin gốc thấy mục này */}
            {iAmRoot && (
              <div className="bg-slate-800 rounded-2xl p-6 shadow-lg border border-slate-700">
                <h2 className="text-lg font-semibold mb-1 flex items-center gap-2 text-white">
                  <ShieldPlus className="w-5 h-5 text-amber-400" /> Admin Phụ
                </h2>
                <p className="text-xs text-slate-400 mb-4">
                  Admin phụ đăng nhập bằng username được cấp, có trang quản trị riêng và
                  chỉ thấy các user do chính họ tạo. Bạn cũng chỉ thấy user của bạn — dữ liệu cách ly hoàn toàn.
                </p>
                <form onSubmit={handleCreateSubAdmin} className="space-y-3 mb-5">
                  <div>
                    <label className="text-xs font-medium text-slate-400 block mb-1">Username admin phụ</label>
                    <input
                      type="text"
                      value={newSubAdminName}
                      onChange={(e) => setNewSubAdminName(e.target.value)}
                      disabled={isLoading}
                      className="w-full bg-slate-900 border border-slate-600 rounded-lg px-4 py-2 focus:border-amber-500 outline-none text-white"
                      placeholder="VD: adminphu1"
                    />
                  </div>
                  <button type="submit" disabled={isLoading} className="w-full bg-amber-600 hover:bg-amber-500 text-white font-medium py-2 rounded-lg transition-all shadow-lg shadow-amber-500/20 flex justify-center items-center gap-2">
                    {isLoading ? 'Đang xử lý...' : 'Tạo Admin Phụ'}
                  </button>
                </form>

                <div className="space-y-2">
                  {subAdmins.map(sub => (
                    <div key={sub.id} className="flex items-center justify-between gap-3 bg-slate-900/50 border border-slate-700/50 rounded-lg px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold flex-shrink-0">
                          {sub.username.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-200 truncate flex items-center gap-1">
                            {sub.username}
                            <Shield className="w-3 h-3 text-amber-400 flex-shrink-0" />
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Đang quản lý {countUsersOf(sub.id)} user
                          </p>
                          <p className="text-[11px] text-cyan-400/80 font-mono flex items-center gap-1" title={portalLinkOf(sub)}>
                            <span className="truncate">{portalLinkOf(sub)}</span>
                            <button
                              type="button"
                              onClick={() => copyLink(portalLinkOf(sub))}
                              className="p-0.5 text-slate-400 hover:text-cyan-300 flex-shrink-0"
                              title="Sao chép link cổng của admin phụ này"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRegenerateSlug(sub)}
                              disabled={isLoading}
                              className="p-0.5 text-slate-400 hover:text-amber-300 flex-shrink-0"
                              title="Đổi link cổng mới (link cũ ngừng hoạt động)"
                            >
                              <RefreshCw className="w-3 h-3" />
                            </button>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSubAdmin(e, sub)}
                        disabled={isLoading}
                        className="p-2 bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white rounded-lg transition-colors border border-rose-500/20 shadow-sm cursor-pointer flex-shrink-0"
                        title="Xóa admin phụ này"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {subAdmins.length === 0 && (
                    <p className="text-center text-slate-500 text-sm italic py-2">Chưa có admin phụ nào</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* List */}
          <div className="lg:col-span-2 space-y-4">
            <p className="text-sm text-slate-400">
              Danh sách user của bạn <span className="text-slate-500">({users.length})</span>
              {!iAmRoot && <span className="text-slate-500"> — chỉ hiển thị các user do bạn tạo</span>}
            </p>
            <div className="flex items-center gap-2 bg-slate-800 p-2 rounded-lg border border-slate-700 mb-4">
              <Search className="w-5 h-5 text-slate-500 ml-2" />
              <input
                type="text"
                placeholder="Tìm kiếm..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-transparent border-none outline-none text-slate-200 w-full p-1"
              />
            </div>

            <div className="space-y-3">
              {filteredUsers.map(user => (
                <div key={user.id} className="bg-slate-800 p-4 rounded-xl border border-slate-700 hover:border-slate-600 transition-all group">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-[150px]">
                      <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg bg-cyan-500/20 text-cyan-400">
                        {user.username.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="font-semibold text-slate-200 flex items-center gap-2">
                          {user.username}
                        </h3>
                        <p className="text-[10px] text-slate-500 font-mono">{user.id.slice(0, 6)}...</p>
                        <p className={`text-[11px] flex items-center gap-1 mt-0.5 ${user.expiresAt ? (user.expiresAt <= now ? 'text-rose-400' : 'text-amber-400') : 'text-slate-500'}`}>
                          <Clock className="w-3 h-3 flex-shrink-0" />
                          {user.expiresAt
                            ? `Hết hạn: ${formatDateTime(user.expiresAt)} · ${remainingText(user.expiresAt, now)}`
                            : 'Không giới hạn'}
                        </p>
                      </div>
                    </div>

                    <div className="flex-1 md:px-4">
                      {editingId === user.id ? (
                        <div className="space-y-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={editSecretValue}
                              onChange={(e) => setEditSecretValue(e.target.value)}
                              className="flex-1 bg-slate-900 border border-indigo-500 rounded px-3 py-1 font-mono text-sm text-white"
                            />
                            <button onClick={() => saveEdit(user.id)} className="p-2 bg-emerald-500/20 text-emerald-400 rounded hover:bg-emerald-500/30"><Save className="w-4 h-4"/></button>
                            <button onClick={() => { setEditingId(null); setEditExpiresAt(''); }} className="p-2 bg-slate-700 text-slate-400 rounded hover:bg-slate-600">✕</button>
                          </div>
                          <div className="flex items-center gap-2">
                            <Clock className="w-3 h-3 text-slate-500 flex-shrink-0" />
                            <input
                              type="datetime-local"
                              value={editExpiresAt}
                              onChange={(e) => setEditExpiresAt(e.target.value)}
                              className="flex-1 bg-slate-900 border border-slate-600 rounded px-3 py-1 text-sm text-white [color-scheme:dark]"
                              title="Ngày giờ hết hạn (để trống = dùng vĩnh viễn)"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="bg-slate-900/50 rounded px-3 py-2 font-mono text-sm text-slate-400 border border-slate-700/50 flex items-center gap-2 overflow-hidden">
                          <Key className="w-3 h-3 text-slate-600 flex-shrink-0" />
                          <span className="truncate">{user.secret}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {editingId !== user.id && (
                        <button onClick={() => startEditing(user)} disabled={isLoading} className="p-2 hover:bg-indigo-500/20 hover:text-indigo-400 text-slate-500 rounded-lg transition-colors">
                          <span className="text-xs font-medium">Sửa</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => handleDelete(e, user)}
                        disabled={isLoading}
                        className="p-2 bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white rounded-lg transition-colors border border-rose-500/20 shadow-sm cursor-pointer z-10"
                        title="Xóa user này"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {filteredUsers.length === 0 && (
                <div className="text-center py-12 text-slate-500 italic">
                  Không tìm thấy user nào
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Danh sách user đã xóa — chỉ admin đang đăng nhập thấy mục của mình */}
        <div className="bg-slate-800 rounded-2xl p-6 shadow-lg border border-slate-700">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-1">
            <h2 className="text-lg font-semibold flex items-center gap-2 text-white">
              <History className="w-5 h-5 text-rose-400" /> User Đã Xóa
              <span className="text-sm text-slate-500 font-normal">({deletedUsers.length})</span>
            </h2>
            {deletedUsers.length > 0 && (
              <button
                onClick={handleClearDeletedHistory}
                disabled={isLoading}
                className="flex items-center gap-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 text-slate-300 rounded-lg border border-slate-600 text-sm"
              >
                <Trash2 className="w-4 h-4" /> Dọn lịch sử
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400 mb-4">
            Ghi lại user đã bị xóa (tự động khi hết hạn hoặc xóa tay): username, ngày giờ hết hạn
            và ngày giờ xóa. Secret key không được lưu lại ở đây.
          </p>
          {deletedUsers.length === 0 ? (
            <p className="text-center text-slate-500 text-sm italic py-4">Chưa có user nào bị xóa</p>
          ) : (
            <div className="space-y-2">
              {deletedUsers.map(d => (
                <div key={d.id} className="flex flex-col md:flex-row md:items-center justify-between gap-2 bg-slate-900/50 border border-slate-700/50 rounded-lg px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full flex items-center justify-center font-bold bg-rose-500/20 text-rose-400 flex-shrink-0">
                      {d.username.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-200 truncate">{d.username}</p>
                      <p className="text-[11px] text-slate-500">
                        {d.reason === 'expired' ? 'Tự động xóa khi hết hạn' : 'Xóa tay'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-1 sm:gap-6 text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-amber-400" />
                      Hết hạn: {formatDateTime(d.expiresAt)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Trash2 className="w-3 h-3 text-rose-400" />
                      Đã xóa: {formatDateTime(d.deletedAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
