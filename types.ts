export interface User {
  id: string;
  username: string;
  secret: string;
  isAdmin: boolean;
  createdAt: number;
  // ID của admin đã tạo tài khoản này (phân quyền cách ly dữ liệu).
  // null/không có = dữ liệu cũ từ trước khi có tính năng admin phụ -> thuộc về admin gốc.
  createdBy?: string | null;
  // Mã ngẫu nhiên dùng làm link cổng riêng của admin (VD: /chatgpt2faa/x7k2p9mq4a),
  // thay cho việc để lộ username trên đường link. Chỉ tài khoản admin mới có.
  portalSlug?: string | null;
  // Ngày giờ hết hạn (epoch ms). Hết hạn thì user tự động bị xóa khỏi database.
  // null/không có = không hẹn giờ, dùng vĩnh viễn như trước.
  expiresAt?: number | null;
}

// Một dòng trong danh sách user đã xóa (bảng deleted_users trên Supabase).
// Chỉ lưu username + các mốc thời gian, KHÔNG lưu secret (secret đã bị xóa cùng user).
export interface DeletedUser {
  id: string;
  username: string;
  expiresAt: number | null;
  deletedAt: number;
  reason: 'expired' | 'manual';
  deletedBy: string;
  createdAt: number | null;
}

export interface AuthState {
  isAuthenticated: boolean;
  currentUser: User | null;
}

// Using a simplified TOTP generation logic interface
export interface OTPData {
  token: string;
  period: number;
  remaining: number;
}
