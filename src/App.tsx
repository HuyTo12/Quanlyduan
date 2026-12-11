import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  LayoutDashboard, 
  Lock, 
  Unlock, 
  LogOut, 
  KeyRound,
  CalendarDays, 
  CalendarRange, 
  BarChart3, 
  Plus, 
  FileUp, 
  ChevronLeft, 
  ChevronRight,
  ChevronDown,
  ChevronUp,
  FileText,
  Paperclip,
  Trash2,
  Download,
  Search,
  Edit,
  CheckCircle2,
  Clock,
  AlertCircle,
  X,
  Share2, Settings, MessageSquare, GripVertical, Bell,
  ArrowLeftRight,
  ArrowDownUp,
} from 'lucide-react';
import { 
  format, 
  addDays, 
  subDays, 
  isSameDay, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  getWeek, 
  startOfWeek, 
  endOfWeek,
  parseISO,
  addMonths,
  differenceInDays,
  isWeekend,
  getMonth,
  getYear,
  startOfDay,
  isBefore,
  getDay,
  endOfDay,
  isSameMonth,
  subMonths
} from 'date-fns';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell 
} from 'recharts';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { createClient } from '@supabase/supabase-js';
import { 
  KPILevel, 
  KPI_CONFIG, 
  Task, 
  calculateTaskDates, 
  TaskStatus
} from './types';

// --- KẾT NỐI SUPABASE & GOOGLE DRIVE ---
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const gasUrl = import.meta.env.VITE_GAS_URL || '';
// createClient ném lỗi (trắng màn hình) nếu URL rỗng -> luôn có giá trị dự phòng để web vẫn hiển thị khi thiếu biến môi trường
const supabase = createClient(supabaseUrl || 'https://placeholder.supabase.co', supabaseAnonKey || 'placeholder-key');

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function ExpandableText({ text, isProject = false }: { text: string, isProject?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  if (!text) return <span>-</span>;
  
  if (isProject) {
    return (
      <div className="max-w-[260px] min-w-[150px]"> {/* Đã mở rộng 30% */}
        <div className={cn(
          "text-sm font-bold text-blue-900 break-words leading-snug transition-all duration-200",
          !expanded && "line-clamp-2"
        )}>
          {text}
        </div>
        {text.length > 30 && (
          <button
            onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
            className="text-blue-400 hover:text-blue-600 mt-0.5 flex items-center transition-colors"
          >
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative max-w-[400px]"> {/* Đã mở rộng Nội dung thêm 30% */}
      <div className={cn(
        "text-sm transition-all duration-200 break-words whitespace-pre-wrap text-slate-600", 
        !expanded && "line-clamp-2"
      )}>
        {text}
      </div>
      {text.length > 50 && (
        <button 
          onClick={() => setExpanded(!expanded)}
          className="text-blue-500 hover:text-blue-700 text-xs mt-1 flex items-center gap-1"
        >
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      )}
    </div>
  );
}

function ExpandableFiles({ files }: { files: string[] }) {
  if (!files || files.length === 0) return <span>-</span>;
  
  return (
    <div className="flex flex-wrap gap-2">
      {files.map((file, i) => (
        <a 
          key={i} 
          href={file} 
          target="_blank"
          rel="noopener noreferrer"
          className="p-1.5 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors"
          title={`Xem file ${i + 1}`}
        >
          <Paperclip size={16} />
        </a>
      ))}
    </div>
  );
}

// --- BỘ CÔNG CỤ XỬ LÝ DỮ LIỆU SOCIAL MEDIA ---
export type SMPlatform = 'Facebook' | 'Zalo' | 'OA Zalo' | 'Tiktok' | 'Shopee';
export type SMSchedule = { platform: SMPlatform; date: string; time: string; };
export type SMData = { format: 'Hình ảnh' | 'Video'; schedules: SMSchedule[]; };
export const getSMData = (task: any): { note: string, smData: SMData | null } => {
  if (!task || !task.note) return { note: '', smData: null };
  const noteStr = String(task.note);
  const separator = 'SM_DATA:::';
  const sepIndex = noteStr.lastIndexOf(separator);
  
  if (sepIndex !== -1) {
    try {
      // Cắt chính xác phần Ghi chú ở trước và phần Mã ẩn ở sau
      const notePart = noteStr.substring(0, sepIndex);
      const jsonPart = noteStr.substring(sepIndex + separator.length);
      return { note: notePart, smData: JSON.parse(jsonPart) };
    } catch (e) {
      return { note: noteStr, smData: null };
    }
  }
  return { note: noteStr, smData: null };
};

export const encodeSMData = (note: string, smData: SMData): string => {
  // Loại bỏ các từ khóa trùng lặp nếu người dùng vô tình nhập vào
  const cleanNote = note ? String(note).replace(/SM_DATA:::/g, '') : '';
  return `${cleanNote}SM_DATA:::${JSON.stringify(smData)}`;
};

type AutoSchedule = { enabled: boolean; mainPlatform: string; subPlatforms: { platform: string; offsetDays: number }[] };

type Toast = {
  id: number;
  message: string;
  type: 'success' | 'delete' | 'edit' | 'error' | 'cancel';
  task?: Task;
  isClosing?: boolean;
};
// --- THÔNG BÁO CÔNG VIỆC HẰNG NGÀY (chỉ áp dụng cho giao diện chính) ---
type NotifySettings = { enabled: boolean; days: number[]; times: string[] };

const NOTIFY_SETTINGS_KEY = 'kpi_notify_settings';
const NOTIFY_ASKED_KEY = 'kpi_notify_asked';
const NOTIFY_FIRED_KEY = 'kpi_notify_fired';
const NOTIFY_LATE_MS = 3 * 60 * 1000; // Trễ quá 3 phút (tab bị ngủ/đóng băng) thì ghi chú "hẹn lúc ..." trong thông báo bù
const MAX_NOTIFY_TIMES = 8;
const DEFAULT_NOTIFY: NotifySettings = { enabled: true, days: [1, 2, 3, 4, 5], times: ['08:30'] };
const WEEKDAY_OPTIONS = [
  { d: 1, label: 'T2' }, { d: 2, label: 'T3' }, { d: 3, label: 'T4' }, { d: 4, label: 'T5' },
  { d: 5, label: 'T6' }, { d: 6, label: 'T7' }, { d: 0, label: 'CN' },
];
// 48 khung giờ, mỗi khung cách nhau 30 phút
const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`);

const slotDate = (base: Date, t: string) => {
  const [h, m] = t.split(':').map(Number);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m);
};

// Các lượt đã báo trong ngày (lưu localStorage để không báo lặp, kể cả khi mở nhiều tab / F5)
const readFired = (dayKey: string): string[] => {
  try {
    const saved = JSON.parse(safeStorage.get(NOTIFY_FIRED_KEY) || '{}');
    return saved.day === dayKey && Array.isArray(saved.keys) ? saved.keys : [];
  } catch { return []; }
};
const writeFired = (dayKey: string, keys: string[]) => safeStorage.set(NOTIFY_FIRED_KEY, JSON.stringify({ day: dayKey, keys }));

// Bộ đếm chạy trong Web Worker: không bị trình duyệt làm chậm như setInterval của tab đang ẩn. Lỗi thì dùng setInterval thường.
const startTicker = (cb: () => void, ms: number) => {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: 'application/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = cb;
    return () => { worker.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const id = setInterval(cb, ms);
    return () => clearInterval(id);
  }
};

// Lượt báo kế tiếp (để hiển thị trong bảng cài đặt)
const getNextNotifyLabel = (settings: NotifySettings): string | null => {
  if (!settings.enabled || settings.days.length === 0) return null;
  const now = new Date();
  const fired = readFired(format(now, 'yyyy-MM-dd'));
  for (let d = 0; d <= 7; d++) {
    const day = addDays(now, d);
    if (!settings.days.includes(day.getDay())) continue;
    const next = [...settings.times].sort().find(t => {
      const at = slotDate(day, t);
      return d === 0 ? at.getTime() > now.getTime() && !fired.includes(t) : true;
    });
    if (next) return `${d === 0 ? 'Hôm nay' : d === 1 ? 'Ngày mai' : format(day, 'dd/MM')} lúc ${next}`;
  }
  return null;
};

const canNotify = () => typeof window !== 'undefined' && 'Notification' in window;

// --- THÔNG BÁO NỀN (Web Push): nhận thông báo theo lịch kể cả khi đã đóng web ---
// Cần: public/sw.js, biến môi trường VITE_VAPID_PUBLIC_KEY, bảng push_subscriptions + Edge Function send-daily-push trên Supabase.
const VAPID_PUBLIC_KEY: string = import.meta.env.VITE_VAPID_PUBLIC_KEY || '';
const PUSH_PREF_KEY = 'kpi_push_pref'; // 'off' = người dùng đã chủ động tắt thông báo nền
type PushStatus = 'unsupported' | 'nokey' | 'denied' | 'off' | 'busy' | 'on' | 'error';

const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const urlBase64ToUint8Array = (base64: string) => {
  const raw = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};

const subscribePush = async (): Promise<PushSubscription> => {
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  return existing || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource });
};

// Gửi đăng ký + lịch hẹn lên Supabase (qua hàm SQL, không ghi trực tiếp vào bảng)
const savePushSubscription = async (sub: PushSubscription, settings: NotifySettings): Promise<boolean> => {
  const keys = sub.toJSON().keys || {};
  const now = new Date();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
    p_enabled: settings.enabled,
    p_days: settings.days,
    p_times: settings.times,
    p_tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh').replace('Asia/Saigon', 'Asia/Ho_Chi_Minh'),
    // Các giờ đã qua trong hôm nay coi như đã báo, tránh bị báo ngay khi vừa chỉnh lịch
    p_sent_day: format(now, 'yyyy-MM-dd'),
    p_sent_keys: settings.times.filter(t => slotDate(now, t).getTime() <= now.getTime()),
  });
  return !error;
};

const safeStorage = {
  get: (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* bỏ qua */ } },
};

const loadNotifySettings = (): NotifySettings => {
  try {
    const raw = safeStorage.get(NOTIFY_SETTINGS_KEY);
    if (!raw) return DEFAULT_NOTIFY;
    const p = JSON.parse(raw);
    const days = Array.isArray(p.days) ? p.days.filter((d: any) => Number.isInteger(d) && d >= 0 && d <= 6) : DEFAULT_NOTIFY.days;
    const times = Array.isArray(p.times) ? p.times.filter((t: any) => TIME_OPTIONS.includes(t)) : [];
    return { enabled: p.enabled !== false, days, times: times.length > 0 ? times : DEFAULT_NOTIFY.times };
  } catch {
    return DEFAULT_NOTIFY;
  }
};

// Danh sách công việc của một ngày (dùng chung cho tab "Công việc hằng ngày" và thông báo)
const getTasksForDate = (tasks: Task[], date: Date): Task[] => {
  const today = startOfDay(new Date());
  const isToday = isSameDay(date, today);
  return tasks.filter(task => {
    if ((task.workingDays || []).some((day: any) => isSameDay(parseISO(day), date))) return true;
    // Dồn việc CHƯA XONG về "Hôm nay" (trừ Thứ 7, CN) nếu đã đến ngày bắt đầu hoặc trễ hạn
    return isToday && !isWeekend(today) && task.status !== TaskStatus.COMPLETED
      && !!task.startDate && isBefore(startOfDay(parseISO(task.startDate)), addDays(today, 1));
  });
};

const buildDailySummary = (tasks: Task[]) => {
  const today = startOfDay(new Date());
  const list = getTasksForDate(tasks, today);
  const done = list.filter(t => t.status === TaskStatus.COMPLETED).length;
  const overdue = list.filter(t => t.status !== TaskStatus.COMPLETED && isBefore(startOfDay(parseISO(t.deadline)), today)).length;
  const title = `Công việc hôm nay (${format(today, 'dd/MM')})`;
  if (list.length === 0) return { title, body: 'Hôm nay bạn không có công việc nào cần xử lý.' };
  const parts = [`${list.length - done} chưa hoàn thành`];
  if (overdue > 0) parts.push(`${overdue} quá hạn`);
  parts.push(`${done} đã xong`);
  return { title, body: `Tổng ${list.length} công việc: ${parts.join(', ')}.` };
};

function SettingsModal({ settings, onChange, onClose, onTest, isPrivate, push }: {
  settings: NotifySettings;
  onChange: (next: NotifySettings) => void;
  onClose: () => void;
  onTest: (delayMs: number) => void;
  isPrivate: boolean;
  push: { status: PushStatus; error: string; onEnable: () => void; onDisable: () => void };
}) {
  const [, setTick] = useState(0);
  useEffect(() => { const id = setInterval(() => setTick(n => n + 1), 30000); return () => clearInterval(id); }, []);
  const nextLabel = getNextNotifyLabel(settings);
  const [permission, setPermission] = useState<string>(canNotify() ? Notification.permission : 'unsupported');

  const requestPermission = async () => {
    if (!canNotify()) return;
    try { setPermission(await Notification.requestPermission()); } catch { /* bỏ qua */ }
  };

  const toggleDay = (d: number) => {
    const days = settings.days.includes(d) ? settings.days.filter(x => x !== d) : [...settings.days, d];
    onChange({ ...settings, days });
  };
  const setTime = (idx: number, value: string) => onChange({ ...settings, times: settings.times.map((t, i) => i === idx ? value : t) });
  const removeTime = (idx: number) => onChange({ ...settings, times: settings.times.filter((_, i) => i !== idx) });
  const addTime = () => {
    if (settings.times.length >= MAX_NOTIFY_TIMES) return;
    // Mặc định lấy khung giờ kế tiếp (cách 30 phút) chưa được dùng
    let i = TIME_OPTIONS.indexOf(settings.times[settings.times.length - 1]);
    for (let n = 0; n < TIME_OPTIONS.length; n++) {
      i = (i + 1) % TIME_OPTIONS.length;
      if (!settings.times.includes(TIME_OPTIONS[i])) break;
    }
    onChange({ ...settings, times: [...settings.times, TIME_OPTIONS[i]] });
  };

  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <h3 className="text-xl font-bold text-blue-900 flex items-center gap-2"><Settings size={22} /> Cài đặt Website</h3>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-slate-100 text-slate-500" title="Đóng"><X size={20} /></button>
        </div>

        <div className="p-6 space-y-6">
          <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100">
            <Bell size={20} className="text-blue-600" />
            <h4 className="font-bold text-slate-800 text-lg">1. Thông báo công việc</h4>
            <label className="relative inline-flex items-center cursor-pointer ml-auto">
              <input type="checkbox" checked={settings.enabled} onChange={() => onChange({ ...settings, enabled: !settings.enabled })} className="sr-only peer" />
              <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
            </label>
          </div>

          {isPrivate && (
            <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">Thông báo chỉ áp dụng cho giao diện chính, không hoạt động ở tài khoản riêng.</p>
          )}

          <div className={cn("space-y-6 transition-opacity", !settings.enabled && "opacity-50 pointer-events-none")}>
            <div className="space-y-3">
              <label className="text-sm font-bold text-slate-600 block">Ngày hiện thông báo</label>
              <div className="flex gap-2">
                {WEEKDAY_OPTIONS.map(({ d, label }) => {
                  const checked = settings.days.includes(d);
                  return (
                    <label key={d} className={cn(
                      "flex-1 flex flex-col items-center gap-1.5 py-2 rounded-xl border-2 cursor-pointer select-none transition-all",
                      checked ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500 hover:border-blue-200"
                    )}>
                      <span className="text-sm font-bold">{label}</span>
                      <input type="checkbox" checked={checked} onChange={() => toggleDay(d)} className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-slate-600">Số lần hiện thông báo trong ngày ({settings.times.length})</label>
                <button
                  onClick={addTime}
                  disabled={settings.times.length >= MAX_NOTIFY_TIMES}
                  className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm transition-colors"
                  title="Thêm lượt thông báo"
                >
                  <Plus size={18} />
                </button>
              </div>
              <div className="space-y-2">
                {settings.times.map((t, idx) => (
                  <div key={idx} className="flex items-center gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                    <span className="text-sm font-semibold text-slate-500 w-14">Lần {idx + 1}</span>
                    <select
                      value={t}
                      onChange={e => setTime(idx, e.target.value)}
                      size={1}
                      className="flex-1 p-2 rounded-lg border border-slate-200 font-bold text-blue-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                      {TIME_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                    {settings.times.length > 1 && (
                      <button onClick={() => removeTime(idx)} className="p-2 rounded-full text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors" title="Xóa lượt này"><X size={16} /></button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <button onClick={() => onTest(0)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold text-sm hover:bg-slate-200 transition-colors">Gửi thông báo thử</button>
              <button onClick={() => onTest(10000)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold text-sm hover:bg-slate-200 transition-colors" title="Chuyển sang tab/cửa sổ khác trong 10 giây để kiểm tra khi web đang chạy nền">Thử sau 10 giây</button>
              {permission === 'default' && (
                <button onClick={requestPermission} className="px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 transition-colors">Cho phép thông báo trình duyệt</button>
              )}
              {permission === 'granted' && <span className="text-sm text-emerald-600 font-semibold flex items-center gap-1"><CheckCircle2 size={16} /> Trình duyệt đã cho phép</span>}
              {permission === 'denied' && <span className="text-sm text-red-500 font-semibold">Trình duyệt đang chặn thông báo – hãy bật lại trong cài đặt của trang web (biểu tượng ổ khóa cạnh thanh địa chỉ).</span>}
              {permission === 'unsupported' && <span className="text-sm text-slate-500">Trình duyệt không hỗ trợ thông báo hệ thống, web sẽ hiện thông báo ngay trong trang.</span>}
            </div>
            {!isPrivate && (
              <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-800 text-sm">Thông báo nền (khi đã đóng web)</p>
                    <p className="text-xs text-slate-500 mt-0.5">Máy chủ gửi thông báo đúng giờ hẹn, không cần mở web hay trình duyệt đang mở tab.</p>
                  </div>
                  {push.status === 'on' && <button onClick={push.onDisable} className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50">Tắt</button>}
                  {(push.status === 'off' || push.status === 'error') && <button onClick={push.onEnable} className="shrink-0 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700">Bật</button>}
                  {push.status === 'busy' && <span className="shrink-0 text-sm text-slate-500">Đang bật...</span>}
                </div>
                {push.status === 'on' && <p className="text-sm text-emerald-600 font-semibold flex items-center gap-1"><CheckCircle2 size={16} /> Đang bật – thông báo vẫn đến khi đóng web (trình duyệt cần còn chạy nền và máy có mạng).</p>}
                {push.status === 'denied' && <p className="text-sm text-red-500">Trình duyệt đang chặn thông báo – hãy cho phép lại trong cài đặt của trang web (biểu tượng ổ khóa cạnh thanh địa chỉ).</p>}
                {push.status === 'unsupported' && <p className="text-sm text-slate-500">Trình duyệt này chưa hỗ trợ thông báo nền (iPhone/iPad: hãy thêm web vào Màn hình chính trước).</p>}
                {push.status === 'nokey' && <p className="text-sm text-amber-700">Chưa cấu hình VITE_VAPID_PUBLIC_KEY trên Vercel – xem hướng dẫn cài đặt thông báo nền.</p>}
                {push.status === 'error' && <p className="text-sm text-red-500 break-words">Không bật được: {push.error}</p>}
              </div>
            )}
            <p className="text-sm text-slate-600 bg-slate-50 rounded-xl p-3">
              {nextLabel ? <>Lần báo kế tiếp: <b className="text-blue-700">{nextLabel}</b></> : 'Chưa có lượt báo nào được hẹn (hãy chọn ít nhất 1 ngày).'}
            </p>
            <p className="text-xs text-slate-400">Thông báo chỉ hiện khi trang web đang được mở trong trình duyệt (có thể ở tab nền). Nếu trình duyệt cho tab ngủ để tiết kiệm bộ nhớ hoặc máy ngủ, thông báo sẽ hiện bù ngay khi bạn quay lại. Cài đặt được lưu riêng cho từng trình duyệt.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- NHẬT KÝ HOẠT ĐỘNG (chuông thông báo góc phải) ---
type ActivityChange = { label: string; from?: string; to?: string };
type ActivityEntry = { id: string; ts: string; workspace: string; taskId: string; project: string; action: string; summary: string; changes: ActivityChange[] };
type ActivityGroup = { id: string; taskId: string; project: string; entries: ActivityEntry[] }; // entries: mới nhất -> cũ nhất

const ACTIVITY_DAYS = 14;
const STATUS_LABELS: Record<string, string> = { NEW: 'Dự án mới', INFO: 'Tìm thông tin', IN_PROGRESS: 'Đang thực hiện', REVIEW: 'Chờ xác nhận', COMPLETED: 'Hoàn thành' };
const ACTION_TITLES: Record<string, string> = { add: 'Giao việc mới', edit: 'Chỉnh sửa', delete: 'Xóa dự án', restore: 'Hoàn tác xóa', purge: 'Xóa vĩnh viễn' };

const activityCutoffMs = () => Date.now() - ACTIVITY_DAYS * 24 * 60 * 60 * 1000;
const isMissingLogTable = (error: any) => !!error && (error.code === 'PGRST205' || error.code === '42P01' || /activity_logs/.test(String(error.message || '')));

const fmtActDate = (value?: string) => {
  if (!value) return '';
  try { const d = parseISO(value); return isNaN(d.getTime()) ? String(value) : format(d, 'dd/MM/yyyy'); } catch { return String(value); }
};

const fmtActivityTime = (ts: string) => {
  const d = new Date(ts);
  const today = startOfDay(new Date());
  if (isSameDay(d, today)) return `Hôm nay ${format(d, 'HH:mm')}`;
  if (isSameDay(d, addDays(today, -1))) return `Hôm qua ${format(d, 'HH:mm')}`;
  return format(d, 'dd/MM HH:mm');
};

// So sánh lịch đăng Social Media cũ/mới thành danh sách thay đổi dễ đọc
const diffSMData = (oldSm: SMData | null, newSm: SMData | null): ActivityChange[] => {
  const out: ActivityChange[] = [];
  if (!newSm && !oldSm) return out;
  if ((oldSm?.format ?? '') !== (newSm?.format ?? '')) out.push({ label: 'Định dạng', from: oldSm?.format, to: newSm?.format });
  const platforms = Array.from(new Set([...(oldSm?.schedules || []), ...(newSm?.schedules || [])].map(s => s.platform)));
  platforms.forEach(platform => {
    const a = oldSm?.schedules.find(s => s.platform === platform);
    const b = newSm?.schedules.find(s => s.platform === platform);
    const fa = a ? `${fmtActDate(a.date)} ${a.time}` : undefined;
    const fb = b ? `${fmtActDate(b.date)} ${b.time}` : undefined;
    if (fa !== fb) out.push({ label: `Lịch đăng ${platform}`, from: oldSm ? (fa ?? 'chưa đặt') : undefined, to: fb ?? 'đã xóa lịch' });
  });
  return out;
};

// So sánh công việc cũ/mới (oldT = null nghĩa là công việc mới tạo). Bỏ qua các trường nội bộ (vị trí hàng, ngày làm việc tự tính...)
const diffTasks = (oldT: Task | null, newT: Task, uploaded = 0): ActivityChange[] => {
  const out: ActivityChange[] = [];
  const add = (label: string, from: string | undefined, to: string | undefined) => {
    if (oldT ? (from ?? '') === (to ?? '') : !to) return;
    out.push({ label, from: oldT ? from : undefined, to });
  };
  add('Tên dự án', oldT?.project, newT.project);
  add('Mô tả', oldT?.description, newT.description);
  add('Deadline', oldT ? fmtActDate(oldT.deadline) : undefined, fmtActDate(newT.deadline));
  add('Mức KPI', oldT ? `Mức ${oldT.kpiLevel}` : undefined, `Mức ${newT.kpiLevel}`);
  if (oldT) add('Trạng thái', STATUS_LABELS[oldT.status] || oldT.status, STATUS_LABELS[newT.status] || newT.status);
  const oldSm = oldT ? getSMData(oldT) : { note: '', smData: null };
  const newSm = getSMData(newT);
  add('Ghi chú', oldSm.note, newSm.note);
  out.push(...diffSMData(oldSm.smData, newSm.smData));
  if (uploaded > 0) out.push({ label: 'Tệp đính kèm', to: `Tải lên ${uploaded} tệp mới` });
  return out;
};

const summarizeChanges = (changes: ActivityChange[]) => {
  if (changes.length === 1) {
    const c = changes[0];
    return `${c.label}: ${c.from !== undefined ? `${c.from || '(trống)'} → ` : ''}${c.to || '(trống)'}`;
  }
  return changes.map(c => c.label).join(', ');
};

const normalizeActivityRow = (row: any): ActivityEntry | null => {
  if (!row || !row.id || !row.action || !row.created_at) return null; // bỏ qua dữ liệu không phải nhật ký
  const ms = Date.parse(row.created_at);
  if (isNaN(ms)) return null;
  return {
    id: String(row.id), ts: new Date(ms).toISOString(), workspace: row.workspace || 'public', taskId: String(row.task_id || ''),
    project: String(row.project || ''), action: String(row.action), summary: String(row.summary || ''),
    changes: Array.isArray(row.changes) ? row.changes : [],
  };
};

// Gộp theo id, chỉ giữ đúng tài khoản + trong 14 ngày, mới nhất lên đầu
const mergeActivities = (list: ActivityEntry[], workspace: string): ActivityEntry[] => {
  const cutoff = activityCutoffMs();
  const map = new Map<string, ActivityEntry>();
  list.forEach(e => { if (e.workspace === workspace && Date.parse(e.ts) >= cutoff) map.set(e.id, e); });
  return Array.from(map.values()).sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)).slice(0, 500);
};

const loadLocalActivities = (workspace: string): ActivityEntry[] => {
  try {
    const parsed = JSON.parse(safeStorage.get(`kpi_activity_${workspace}`) || '[]');
    return mergeActivities(Array.isArray(parsed) ? parsed : [], workspace);
  } catch { return []; }
};

// Nhiều thao tác liên tiếp trên cùng 1 dự án (trong cùng ngày) gom thành 1 ô
const groupActivities = (entries: ActivityEntry[]): ActivityGroup[] => {
  const groups: ActivityGroup[] = [];
  entries.forEach(e => {
    const last = groups[groups.length - 1];
    if (last && last.taskId === e.taskId && isSameDay(new Date(last.entries[last.entries.length - 1].ts), new Date(e.ts))) last.entries.push(e);
    else groups.push({ id: e.id, taskId: e.taskId, project: e.project, entries: [e] });
  });
  return groups;
};

const entryBrief = (e: ActivityEntry) => (e.action === 'edit' && e.changes.length > 0 ? e.changes.map(c => c.label).join(', ') : e.summary);
const groupSummary = (g: ActivityGroup) => {
  if (g.entries.length === 1) return g.entries[0].summary;
  return Array.from(new Set(g.entries.map(entryBrief))).join(' • ');
};

function ActivityBell({ entries, workspace }: { entries: ActivityEntry[]; workspace: string }) {
  const seenKey = `kpi_activity_seen_${workspace}`;
  const [open, setOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const [lastSeen, setLastSeen] = useState(() => Date.now());
  const [seenSnapshot, setSeenSnapshot] = useState(0); // mốc "đã xem" lúc mở bảng, dùng để tô nền đỏ nhạt cho thông báo mới
  const [hover, setHover] = useState<{ id: string; top: number; left: number; width: number } | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  const groups = useMemo(() => groupActivities(entries), [entries]);
  const isUnread = (g: ActivityGroup, since: number) => g.entries.some(e => Date.parse(e.ts) > since);
  const unreadCount = groups.filter(g => isUnread(g, lastSeen)).length;
  const hoverGroup = hover ? groups.find(g => g.id === hover.id) : undefined;

  const markSeen = () => {
    const now = Date.now();
    setLastSeen(now);
    safeStorage.set(seenKey, String(now));
  };

  // Lần đầu dùng ở trình duyệt này thì lịch sử cũ coi như đã xem; đổi tài khoản thì nạp lại mốc đã xem
  useEffect(() => {
    const raw = safeStorage.get(seenKey);
    if (raw && Number(raw)) setLastSeen(Number(raw));
    else markSeen();
    setOpen(false);
    setHover(null);
  }, [workspace]);

  // Đang mở bảng mà có thông báo mới đến thì vẫn coi là đã xem (nhưng giữ nền đỏ nhạt nhờ seenSnapshot)
  useEffect(() => { if (open) markSeen(); }, [open, entries]);

  useEffect(() => {
    if (!open) { setEntered(false); return; }
    const id = requestAnimationFrame(() => setEntered(true));
    const onMouseDown = (e: MouseEvent) => { if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKey);
    return () => { cancelAnimationFrame(id); document.removeEventListener('mousedown', onMouseDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const toggle = () => {
    if (!open) setSeenSnapshot(lastSeen);
    setHover(null);
    setOpen(o => !o);
  };

  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const scheduleClose = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setHover(null), 150);
  };
  // Bảng chi tiết mở ra bên trái khung thông báo, ngang hàng với ô đang trỏ tới
  const showDetail = (g: ActivityGroup, cell: HTMLElement) => {
    cancelClose();
    const dd = dropdownRef.current?.getBoundingClientRect();
    if (!dd) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let width = Math.min(520, Math.max(340, vw * 0.36));
    let left = dd.left - width - 8;
    if (left < 8) {
      width = dd.left - 16 >= 260 ? dd.left - 16 : vw - 16;
      left = 8;
    }
    setHover({ id: g.id, top: Math.min(Math.max(8, cell.getBoundingClientRect().top), vh - 260), left, width });
  };

  return (
    <div ref={wrapperRef} className="fixed top-3 right-6 z-[90]">
      <button
        onClick={toggle}
        title="Hoạt động trong 14 ngày gần nhất"
        className={cn("group relative w-10 h-10 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center hover:shadow-lg hover:text-blue-600 transition-all", open ? "text-blue-600" : "text-slate-600")}
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 h-3 min-w-[12px] rounded-full bg-red-500 ring-2 ring-white text-white text-[0px] font-bold flex items-center justify-center transition-all duration-200 group-hover:h-5 group-hover:min-w-[20px] group-hover:px-1 group-hover:text-[11px]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={dropdownRef}
          className={cn(
            "absolute right-0 top-12 w-[25vw] min-w-[min(340px,calc(100vw-2rem))] max-w-[min(480px,calc(100vw-2rem))] h-[55vh] min-h-[360px] max-h-[600px] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden origin-top-right transition-all duration-200",
            entered ? "opacity-100 scale-100" : "opacity-0 scale-75"
          )}
        >
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-blue-900">Hoạt động gần đây</h3>
            <span className="text-xs text-slate-400">{ACTIVITY_DAYS} ngày qua</span>
          </div>
          <div className="flex-1 overflow-y-auto p-3" onScroll={() => setHover(null)}>
            {groups.length === 0 ? (
              <p className="h-full flex items-center justify-center text-sm text-slate-400 text-center px-6">Chưa có hoạt động nào trong {ACTIVITY_DAYS} ngày qua.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {groups.map(g => (
                  <div
                    key={g.id}
                    onMouseEnter={e => showDetail(g, e.currentTarget)}
                    onMouseLeave={scheduleClose}
                    onClick={e => showDetail(g, e.currentTarget)}
                    className={cn(
                      "aspect-square rounded-2xl border p-3 flex flex-col overflow-hidden transition-colors",
                      isUnread(g, seenSnapshot) ? "bg-red-50 border-red-200" : "bg-white border-slate-200",
                      hover?.id === g.id && "ring-2 ring-blue-300"
                    )}
                  >
                    <p className="font-bold text-lg leading-snug text-slate-800 line-clamp-2 break-words">{g.project}</p>
                    <p className="mt-1 text-sm text-slate-600 line-clamp-3 break-words">{groupSummary(g)}</p>
                    <div className="mt-auto pt-2 flex items-center justify-between gap-1 text-xs text-slate-400">
                      <span className="truncate">{fmtActivityTime(g.entries[0].ts)}</span>
                      {g.entries.length > 1 && <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 font-semibold">{g.entries.length} thao tác</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {open && hover && hoverGroup && (
        <div
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          className="fixed bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in"
          style={{ top: hover.top, left: hover.left, width: hover.width, maxHeight: window.innerHeight - hover.top - 12 }}
        >
          <div className="p-5 border-b border-slate-100">
            <p className="text-xl font-bold text-blue-900 break-words">{hoverGroup.project}</p>
            <p className="text-sm text-slate-400 mt-1">{hoverGroup.entries.length} thao tác • {fmtActivityTime(hoverGroup.entries[hoverGroup.entries.length - 1].ts)}{hoverGroup.entries.length > 1 && ` → ${fmtActivityTime(hoverGroup.entries[0].ts)}`}</p>
          </div>
          <div className="p-5 space-y-3 overflow-y-auto">
            {hoverGroup.entries.map(e => (
              <div key={e.id} className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-slate-800">{ACTION_TITLES[e.action] || 'Thao tác'}</span>
                  <span className="text-xs text-slate-400 whitespace-nowrap">{format(new Date(e.ts), 'HH:mm dd/MM/yyyy')}</span>
                </div>
                {e.changes.length === 0 ? (
                  <p className="text-sm text-slate-600 break-words">{e.summary}</p>
                ) : e.changes.map((c, i) => (
                  <p key={i} className="text-sm text-slate-600 break-words">
                    <span className="font-semibold">{c.label}: </span>
                    {c.from !== undefined && <><span className="text-slate-400 line-through">{c.from || '(trống)'}</span>{' → '}</>}
                    <span className="text-blue-700">{c.to || '(trống)'}</span>
                  </p>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  // --- BỘ NHỚ LƯU TRẠNG THÁI TAB KHI F5 ---
  const [activeSection, setActiveSection] = useState(() => {
    // Kiểm tra xem trình duyệt có lưu tab nào trước đó không
    const savedSection = localStorage.getItem('savedActiveSection');
    // Nếu có thì lấy tab đó, nếu không thì mặc định mở tab Công Việc Hằng Ngày
    return savedSection || 'cong-viec-hang-ngay';
  });

  // Mỗi khi bạn click chuyển tab, tự động lưu tên tab đó vào trình duyệt
  useEffect(() => {
    localStorage.setItem('savedActiveSection', activeSection);
  }, [activeSection]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  
  // BIẾN LƯU % TẢI FILE & XÓA THÔNG MINH
  const [uploadProgress, setUploadProgress] = useState<{ current: number, total: number, percentage: number } | null>(null);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const [deleteConfirmTask, setDeleteConfirmTask] = useState<any>(null);

  // --- HỆ THỐNG ĐĂNG NHẬP ẨN (WORKSPACE) ---
  const [workspace, setWorkspace] = useState(() => localStorage.getItem('kpi_workspace') || 'public');
  const [showPinModal, setShowPinModal] = useState(false);
  const [showChangePinModal, setShowChangePinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [secretClickCount, setSecretClickCount] = useState(0);

  // Lấy dữ liệu từ Supabase (Đã kẹp thêm bộ lọc Workspace)
  const [tasksLoaded, setTasksLoaded] = useState(false); // Đã tải xong dữ liệu thật từ Supabase chưa (để thông báo không báo sai số việc)
  const fetchTasks = async () => {
    const { data, error } = await supabase.from('projects')
      .select('*')
      .eq('workspace', workspace) // Bộ lọc phép thuật: Tách biệt hoàn toàn data
      .order('createdAt', { ascending: false });
    if (!error && data) {
      setTasks(data);
      setTasksLoaded(true);
    } else if (safeStorage.get(`kpi_tasks_${workspace}`)) {
      setTasksLoaded(true); // Mất mạng/lỗi Supabase: vẫn báo theo dữ liệu đã lưu gần nhất
    }
  };

  // Mỗi khi đổi tài khoản (workspace thay đổi) -> Load lại data & Nhớ vào trình duyệt
  useEffect(() => { 
    safeStorage.set('kpi_workspace', workspace);
    setTasksLoaded(false);
    fetchTasks(); 
  }, [workspace]);

  // Bộ nhớ đệm tạm thời (Cũng tách riêng rẽ để không bị đè dữ liệu lên nhau)
  useEffect(() => {
    try {
      const savedTasks = safeStorage.get(`kpi_tasks_${workspace}`);
      if (savedTasks) setTasks(JSON.parse(savedTasks));
    } catch { /* cache hỏng -> bỏ qua, dữ liệu thật sẽ tải từ Supabase */ }
  }, [workspace]);

  useEffect(() => {
    if (tasks.length > 0) safeStorage.set(`kpi_tasks_${workspace}`, JSON.stringify(tasks));
  }, [tasks, workspace]);

  // Đẩy file lên Google Drive
  const uploadToDrive = async (base64: string, projectName: string, fileName: string, folderId?: string) => {
    try {
      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ base64, projectName, date: format(new Date(), 'dd-MM-yyyy'), fileName: fileName, folderId: folderId || "" })
      });
      const result = await response.json();
      if (result.status === 'error') alert("Lỗi từ Google Drive: " + result.error);
      return result.status === 'success' ? result.url : null;
    } catch (e: any) {
      alert("Lỗi kết nối Google Drive! Hãy kiểm tra lại VITE_GAS_URL. Chi tiết: " + e.message);
      return null;
    }
  };

  const showToast = (message: string, type: 'success' | 'delete' | 'edit' | 'error' | 'cancel', task?: Task) => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type, task }]);
    setTimeout(() => setToasts(prev => prev.map(t => t.id === id ? { ...t, isClosing: true } : t)), 4700);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 5000);
  };

  // --- NHẬT KÝ HOẠT ĐỘNG: lưu cục bộ + đồng bộ bảng Supabase `activity_logs` (nếu chưa tạo bảng thì chỉ lưu cục bộ) ---
  const [activities, setActivities] = useState<ActivityEntry[]>([]);
  const remoteLogOk = useRef(true);
  const oldLogsPurged = useRef(false);

  const logActivity = (task: { id: string; project: string }, action: string, summary: string, changes: ActivityChange[] = []) => {
    const entry: ActivityEntry = { id: crypto.randomUUID(), ts: new Date().toISOString(), workspace, taskId: task.id, project: task.project, action, summary, changes };
    setActivities(prev => mergeActivities([entry, ...prev], workspace));
    if (!remoteLogOk.current) return;
    supabase.from('activity_logs')
      .insert({ id: entry.id, created_at: entry.ts, workspace, task_id: entry.taskId, project: entry.project, action, summary, changes })
      .then(({ error }) => { if (isMissingLogTable(error)) remoteLogOk.current = false; }, () => {});
  };

  useEffect(() => {
    remoteLogOk.current = true;
    setActivities(loadLocalActivities(workspace));
    const fetchRemote = async () => {
      if (!remoteLogOk.current) return;
      const { data, error } = await supabase.from('activity_logs').select('*')
        .eq('workspace', workspace).gte('created_at', new Date(activityCutoffMs()).toISOString())
        .order('created_at', { ascending: false }).limit(500);
      if (error) { if (isMissingLogTable(error)) remoteLogOk.current = false; return; }
      const rows = (data || []).map(normalizeActivityRow).filter((r): r is ActivityEntry => !!r);
      setActivities(prev => mergeActivities([...prev, ...rows], workspace));
      if (!oldLogsPurged.current) { // dọn nhật ký quá 14 ngày (1 lần mỗi phiên)
        oldLogsPurged.current = true;
        supabase.from('activity_logs').delete().lt('created_at', new Date(activityCutoffMs()).toISOString()).then(() => {}, () => {});
      }
    };
    fetchRemote();
    const timer = setInterval(fetchRemote, 60000);
    window.addEventListener('focus', fetchRemote);
    return () => { clearInterval(timer); window.removeEventListener('focus', fetchRemote); };
  }, [workspace]);

  useEffect(() => {
    safeStorage.set(`kpi_activity_${workspace}`, JSON.stringify(activities.filter(a => a.workspace === workspace).slice(0, 300)));
  }, [activities, workspace]);

  // THÊM MỚI: Bộ nhớ để lưu các đồng hồ đếm ngược chờ xóa
  const deleteTimeouts = useRef<{ [key: string]: any }>({});

  const handleUndo = (task: Task, toastId: number) => {
    // 1. Dừng ngay đồng hồ đếm ngược xóa lại (Chặn không cho nó tự xóa nữa)
    if (deleteTimeouts.current[task.id]) {
      clearTimeout(deleteTimeouts.current[task.id]);
      delete deleteTimeouts.current[task.id];
    }

    // 2. Phục hồi trạng thái: Bỏ dự án khỏi danh sách "Chờ xóa"
    setPendingDeleteIds(prev => prev.filter(id => id !== task.id));

    // 3. Phục hồi giao diện (nếu vừa bấm xóa vĩnh viễn và bị ẩn đi)
    setTasks(prev => {
      const exists = prev.find(t => t.id === task.id);
      if (!exists) return [task, ...prev]; // Trả lại dự án lên đầu bảng
      return prev;
    });

    logActivity(task, 'restore', 'Hoàn tác xóa dự án');

    // 4. Tắt thông báo cũ và báo thành công
    setToasts(prev => prev.filter(t => t.id !== toastId));
    showToast('Đã hoàn tác, dự án trở lại bình thường', 'success');
  };

  // --- HỆ THỐNG XÓA THÔNG MINH 2 LỚP (CÓ HOÀN TÁC) ---
  const permanentlyDelete = async (task: any) => {
    // Xóa thật sự trên Drive
    const driveLink = task.files?.find((f: string) => f.includes('drive.google.com'));
    if (driveLink) {
      const match = driveLink.match(/folders\/([a-zA-Z0-9_-]+)/);
      if (match) fetch(gasUrl, { method: 'POST', body: JSON.stringify({ action: 'delete', folderId: match[1] }) }).catch(() => {});
    }
    // Xóa thật sự trên Supabase
    const { error } = await supabase.from('projects').delete().eq('id', task.id);
    if (!error) {
      setTasks(prev => prev.filter(t => t.id !== task.id));
      setPendingDeleteIds(prev => prev.filter(id => id !== task.id));
    }
  };

  const executeDelete = async (task: any, isPermanent: boolean) => {
    setDeleteConfirmTask(null);
    
    if (!isPermanent) {
      // LẦN 1: Chuyển vào hàng chờ
      const isPast = isBefore(parseISO(task.deadline), startOfDay(new Date()));
      const waitTime = isPast ? 3 * 24 * 60 * 60 * 1000 : 30 * 60 * 1000;
      
      // Dùng type 'delete' để hiện nút Hoàn tác thay vì 'error'
      showToast(isPast ? 'Dự án sẽ bị xoá sau 3 ngày' : 'Dự án sẽ bị xoá sau 30 phút', 'delete', task);
      logActivity(task, 'delete', isPast ? 'Xóa dự án (tự xóa hẳn sau 3 ngày)' : 'Xóa dự án (tự xóa hẳn sau 30 phút)');
      setPendingDeleteIds(prev => [...prev, task.id]);
      
      // Hẹn giờ xóa thật sự và cất vào bộ nhớ
      const timer = setTimeout(() => permanentlyDelete(task), waitTime);
      deleteTimeouts.current[task.id] = timer;
      
    } else {
      // LẦN 2: Bấm xóa vĩnh viễn
      showToast('Đang xóa dự án vĩnh viễn...', 'delete', task);
      logActivity(task, 'purge', 'Xóa vĩnh viễn dự án');
      
      // Xóa ảo trên giao diện ngay lập tức để người dùng thấy nó biến mất
      setTasks(prev => prev.filter(t => t.id !== task.id));
      setPendingDeleteIds(prev => prev.filter(id => id !== task.id));
      
      // Cho 5 giây hối hận trước khi gửi lệnh xóa đi thật sự
      const timer = setTimeout(() => permanentlyDelete(task), 5000);
      deleteTimeouts.current[task.id] = timer;
    }
  };

  const deleteTask = (id: string) => {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    setDeleteConfirmTask(task);
  };

  // --- HÀM THÊM / SỬA CÓ TÍNH % TẢI FILE ---
  const addTask = async (newTask: any) => {
    let driveLinks: string[] = [];
    const filesToUpload = newTask.files?.filter((f: any) => f.startsWith('data:')) || [];
    
    if (filesToUpload.length > 0) {
      setUploadProgress({ current: 0, total: filesToUpload.length, percentage: 0 });
      for (let i = 0; i < filesToUpload.length; i++) {
        const fileData = filesToUpload[i];
        const parts = fileData.split("|||");
        const actualBase64 = parts[0];
        const fileName = parts[1] || "file_dinh_kem";
        
        const link = await uploadToDrive(actualBase64, newTask.project, fileName);
        if (link && !driveLinks.includes(link)) driveLinks.push(link);
        
        setUploadProgress({ current: i + 1, total: filesToUpload.length, percentage: Math.round(((i + 1) / filesToUpload.length) * 100) });
      }
      setTimeout(() => setUploadProgress(null), 1000);
    }

    const deadlineDate = parseISO(newTask.deadline);
    const { startDate, workingDays } = calculateTaskDates(deadlineDate, newTask.kpiLevel);
    const kpiPoints = KPI_CONFIG[newTask.kpiLevel].points;
    
    const taskRecord = {
      ...newTask,
      id: crypto.randomUUID(),
      startDate: startDate.toISOString(),
      workingDays: workingDays.map((d: any) => d.toISOString()),
      dailyKpiPoints: kpiPoints / workingDays.length,
      createdAt: newTask.createdAt || new Date().toISOString(),
      status: 'NEW',
      workspace: workspace, // Đã thêm: Đóng dấu tài khoản để không bị nhầm lẫn
      files: driveLinks
    };
    
    const { error } = await supabase.from('projects').insert([taskRecord]);
    if (!error) {
      setTasks(prev => [taskRecord, ...prev]);
      logActivity(taskRecord, 'add', 'Giao việc / thêm dự án mới', diffTasks(null, taskRecord as Task, filesToUpload.length));
      showToast('Đã giao việc & lưu Cloud thành công', 'success', taskRecord as Task);
    }
  };

  const updateTask = async (updatedTask: Task): Promise<boolean> => {
    let driveLinks: string[] = [];
    let existingFolderId = "";

    const oldLink = updatedTask.files.find((f: any) => f.includes('drive.google.com'));
    if (oldLink) {
      driveLinks.push(oldLink);
      const match = oldLink.match(/folders\/([a-zA-Z0-9_-]+)/);
      if (match) existingFolderId = match[1];
    }

    const filesToUpload = updatedTask.files?.filter((f: any) => f.startsWith('data:')) || [];
    
    if (filesToUpload.length > 0) {
      setUploadProgress({ current: 0, total: filesToUpload.length, percentage: 0 });
      for (let i = 0; i < filesToUpload.length; i++) {
        const fileData = filesToUpload[i];
        const parts = fileData.split("|||");
        const actualBase64 = parts[0];
        const fileName = parts[1] || "file_dinh_kem";
        
        const link = await uploadToDrive(actualBase64, updatedTask.project, fileName, existingFolderId);
        if (link && !driveLinks.includes(link)) driveLinks.push(link);
        
        setUploadProgress({ current: i + 1, total: filesToUpload.length, percentage: Math.round(((i + 1) / filesToUpload.length) * 100) });
      }
      setTimeout(() => setUploadProgress(null), 1000);
    }

    const oldTask = tasks.find(t => t.id === updatedTask.id) || null;
    updatedTask.files = driveLinks;
    const { error } = await supabase.from('projects').update(updatedTask).eq('id', updatedTask.id);
    if (error) {
      showToast('Không lưu được thay đổi lên Cloud, vui lòng thử lại', 'error');
      return false;
    }
    setTasks(prev => prev.map(t => t.id === updatedTask.id ? updatedTask : t));
    if (oldTask) {
      const changes = diffTasks(oldTask, updatedTask, filesToUpload.length);
      if (changes.length > 0) logActivity(updatedTask, 'edit', summarizeChanges(changes), changes);
    }
    return true;
  };

  const [doubleClickTask, setDoubleClickTask] = useState<Task | null>(null);
  // BẬT TẮT BẢNG CHỈNH SỬA TOÀN CẦU
  const [globalEditTask, setGlobalEditTask] = useState<Task | null>(null);
  useEffect(() => {
    const listener = (e: any) => setGlobalEditTask(e.detail);
    window.addEventListener('TRIGGER_EDIT', listener);
    return () => window.removeEventListener('TRIGGER_EDIT', listener);
  }, []);
  const [timelineActionTask, setTimelineActionTask] = useState<Task | null>(null);
  // --- THÊM: TRẠNG THÁI KÉO THẢ TOÀN MÀN HÌNH ---
  const [isGlobalDragging, setIsGlobalDragging] = useState(false);
  useEffect(() => {
    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer?.types.includes('Files')) setIsGlobalDragging(true);
    };
    const handleDragLeave = (e: DragEvent) => {
      e.preventDefault();
      // Chỉ tắt hiệu ứng khi con chuột thực sự rời khỏi trình duyệt
      if (e.clientX === 0 && e.clientY === 0) setIsGlobalDragging(false);
    };
    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      setIsGlobalDragging(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        // Phóng sự kiện mang theo file đi toàn hệ thống
        window.dispatchEvent(new CustomEvent('GLOBAL_FILE_DROP', { detail: e.dataTransfer.files }));
      }
    };
    
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);
    
    return () => {
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, []);
  // BẬT TẮT BẢNG XEM CHI TIẾT TOÀN CẦU
  const [globalViewTask, setGlobalViewTask] = useState<Task | null>(null);
  useEffect(() => {
    const listener = (e: any) => setGlobalViewTask(e.detail);
    window.addEventListener('TRIGGER_VIEW', listener);
    return () => window.removeEventListener('TRIGGER_VIEW', listener);
  }, []);

  // --- THÔNG BÁO CÔNG VIỆC HẰNG NGÀY ---
  const [showSettings, setShowSettings] = useState(false);
  const [showNotifyPrompt, setShowNotifyPrompt] = useState(false);
  const [notifySettings, setNotifySettings] = useState<NotifySettings>(loadNotifySettings);

  const updateNotifySettings = (next: NotifySettings) => {
    setNotifySettings(next);
    safeStorage.set(NOTIFY_SETTINGS_KEY, JSON.stringify(next));
    // Các giờ đã qua trong hôm nay coi như đã báo, để vừa chỉnh cài đặt xong không bị báo bù ngay
    const now = new Date();
    const dayKey = format(now, 'yyyy-MM-dd');
    writeFired(dayKey, Array.from(new Set([...readFired(dayKey), ...next.times.filter(t => slotDate(now, t).getTime() <= now.getTime())])));
  };

  // Luôn trỏ tới bản mới nhất để bộ hẹn giờ không bị "cũ" dữ liệu
  const fireDailyNotification = useRef<(tag?: string, prefix?: string) => void>(() => {});
  fireDailyNotification.current = (tag = `kpi-test-${Date.now()}`, prefix = '') => {
    const { title, body } = buildDailySummary(tasks);
    if (canNotify() && Notification.permission === 'granted') {
      try {
        // Mỗi lượt có tag riêng: dùng chung 1 tag sẽ khiến trình duyệt thay thế thông báo cũ một cách âm thầm (không hiện lại)
        const n = new Notification(title, { body: prefix + body, tag, requireInteraction: true });
        n.onclick = () => { window.focus(); setActiveSection('cong-viec-hang-ngay'); n.close(); };
        return;
      } catch { /* một số trình duyệt di động không cho tạo trực tiếp -> dùng thông báo trong trang */ }
    }
    showToast(`${title}: ${prefix}${body}`, 'success');
  };

  // Lần đầu truy cập ở trình duyệt này: hỏi quyền thông báo
  useEffect(() => {
    if (canNotify() && Notification.permission === 'default' && !safeStorage.get(NOTIFY_ASKED_KEY)) setShowNotifyPrompt(true);
  }, []);

  const answerNotifyPrompt = async (allow: boolean) => {
    safeStorage.set(NOTIFY_ASKED_KEY, '1');
    setShowNotifyPrompt(false);
    if (allow && canNotify()) {
      try { await Notification.requestPermission(); } catch { /* bỏ qua */ }
      if (Notification.permission === 'granted') enablePush(); // cho phép xong thì bật luôn thông báo nền
    }
  };

  // --- Thông báo nền (Web Push) ---
  const [pushStatus, setPushStatus] = useState<PushStatus>(() =>
    !pushSupported() ? 'unsupported' : !VAPID_PUBLIC_KEY ? 'nokey' : Notification.permission === 'denied' ? 'denied' : 'off');
  const [pushError, setPushError] = useState('');
  const notifySettingsRef = useRef(notifySettings);
  notifySettingsRef.current = notifySettings;

  const enablePush = async (silent = false) => {
    if (!pushSupported() || !VAPID_PUBLIC_KEY) return;
    setPushStatus('busy');
    setPushError('');
    try {
      let permission = Notification.permission;
      if (permission === 'default') permission = await Notification.requestPermission();
      if (permission !== 'granted') { setPushStatus(permission === 'denied' ? 'denied' : 'off'); return; }
      const sub = await subscribePush();
      if (!(await savePushSubscription(sub, notifySettingsRef.current))) throw new Error('Không lưu được lịch lên Supabase (đã chạy file push_setup.sql chưa?)');
      safeStorage.set(PUSH_PREF_KEY, 'on');
      setPushStatus('on');
      if (!silent) showToast('Đã bật thông báo nền', 'success');
    } catch (e) {
      setPushStatus('error');
      setPushError(e instanceof Error ? e.message : 'Lỗi không xác định');
    }
  };

  const disablePush = async () => {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
    } catch { /* bỏ qua */ }
    safeStorage.set(PUSH_PREF_KEY, 'off');
    setPushStatus('off');
  };

  // Đã được cấp quyền từ trước (và chưa chủ động tắt) thì tự đăng ký lại/đồng bộ lịch khi mở web ở giao diện chính
  useEffect(() => {
    if (workspace !== 'public' || !pushSupported() || !VAPID_PUBLIC_KEY) return;
    if (Notification.permission === 'granted' && safeStorage.get(PUSH_PREF_KEY) !== 'off') enablePush(true);
  }, [workspace]);

  // Đổi ngày/giờ trong Cài đặt -> cập nhật lịch trên máy chủ
  useEffect(() => {
    if (pushStatus !== 'on') return;
    const id = setTimeout(async () => {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) await savePushSubscription(sub, notifySettings);
      } catch { /* bỏ qua */ }
    }, 800);
    return () => clearTimeout(id);
  }, [notifySettings, pushStatus]);

  // Bấm vào thông báo nền -> mở tab "Công việc hằng ngày"
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('open') === 'daily') {
      setActiveSection('cong-viec-hang-ngay');
      window.history.replaceState(null, '', window.location.pathname);
    }
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => { if (e.data && e.data.type === 'OPEN_DAILY') setActiveSection('cong-viec-hang-ngay'); };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  // Bộ hẹn giờ: chỉ chạy ở giao diện chính (public) và sau khi đã tải xong dữ liệu
  useEffect(() => {
    if (workspace !== 'public' || !tasksLoaded || !notifySettings.enabled || pushStatus === 'on') return; // Đã có thông báo nền từ máy chủ thì không báo lặp trong trang
    const check = () => {
      const now = new Date();
      if (!notifySettings.days.includes(now.getDay())) return;
      const dayKey = format(now, 'yyyy-MM-dd');
      const fired = readFired(dayKey);
      // Mọi lượt đã đến giờ mà chưa báo (kể cả bị lỡ do tab ngủ / máy ngủ) -> báo 1 thông báo cho lượt mới nhất
      const due = notifySettings.times.filter(t => !fired.includes(t) && slotDate(now, t).getTime() <= now.getTime()).sort();
      if (due.length === 0) return;
      writeFired(dayKey, [...fired, ...due]);
      const latest = due[due.length - 1];
      const late = now.getTime() - slotDate(now, latest).getTime() > NOTIFY_LATE_MS;
      fireDailyNotification.current(`kpi-${dayKey}-${latest}`, late ? `(Hẹn lúc ${latest}) ` : '');
    };
    check();
    const stopTicker = startTicker(check, 10000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    return () => {
      stopTicker();
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
    };
  }, [workspace, tasksLoaded, notifySettings, pushStatus]);

  // Kiểm tra mã PIN (dùng chung cho nút Mở khóa và phím Enter)
  const unlockPrivate = async () => {
    const { data } = await supabase.from('app_settings').select('value').eq('key', 'admin_pin').single();
    // Ưu tiên data Supabase, nếu đứt mạng/lỗi RLS thì dùng mã dự phòng
    const validPin = (data && data.value) ? data.value : '151101';
    if (pinInput === validPin) {
      setWorkspace('private'); setPinInput(''); setShowPinModal(false);
      showToast('Đã mở khóa tài khoản thành công!', 'success');
    } else {
      showToast('Sai mã PIN!', 'error'); setPinInput('');
    }
  };

  return (
    <div className="flex h-screen bg-[#f0f7ff] text-slate-800 font-sans overflow-hidden">
      
      {/* OVERLAY KÉO THẢ FILE TOÀN MÀN HÌNH */}
      {isGlobalDragging && (
        <div className="fixed inset-0 z-[9999] bg-white/70 backdrop-blur-sm border border-blue-400 flex items-center justify-center pointer-events-none">
          <span className="text-sm font-light text-blue-600 tracking-wider">Thả file và hình ảnh</span>
        </div>
      )}
      
      {/* Bảng chọn Sửa/Xóa khi Double Click */}
      {doubleClickTask && (
        <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-sm flex items-center justify-center animate-in fade-in">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-sm w-full text-center space-y-4">
            <h3 className="text-2xl font-bold text-slate-800">Tùy chọn Dự án</h3>
            <p className="text-slate-500 text-sm mb-4">Bạn muốn thao tác gì với dự án này?</p>
            <div className="flex flex-col gap-3">
              <button 
  onClick={() => {
    window.dispatchEvent(new CustomEvent('TRIGGER_EDIT', { detail: doubleClickTask }));
    setDoubleClickTask(null);
  }}
  className="flex-1 bg-blue-600 text-white p-3 rounded-xl font-bold hover:bg-blue-700 transition-all flex items-center justify-center gap-2 shadow-sm"
>
  <Edit size={20} /> Chỉnh sửa
</button>
              <button 
                onClick={() => {
                  deleteTask(doubleClickTask.id);
                  setDoubleClickTask(null);
                }} 
                className="w-full bg-red-500 text-white font-bold py-3 rounded-xl hover:bg-red-600 shadow-lg shadow-red-200 transition-colors flex justify-center items-center gap-2"
              >
                <Trash2 size={18} /> Xóa Dự án
              </button>
              <button 
                onClick={() => setDoubleClickTask(null)} 
                className="w-full bg-slate-100 text-slate-600 font-bold py-3 rounded-xl hover:bg-slate-200 transition-colors mt-2"
              >
                Hủy bỏ
              </button>
            </div>
          </div>
        </div>
      )}
{/* Bảng chọn khi Double Click ở Timeline */}
      {timelineActionTask && (
        <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-sm flex items-center justify-center animate-in fade-in">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-sm w-full text-center space-y-4">
            <h3 className="text-2xl font-bold text-slate-800">Tùy chọn Dự án</h3>
            <p className="text-slate-500 text-sm mb-4">Bạn muốn thao tác gì với dự án này?</p>
            <div className="flex flex-col gap-3">
              <button 
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('TRIGGER_VIEW', { detail: timelineActionTask }));
                  setTimelineActionTask(null);
                }} 
                className="w-full bg-emerald-500 text-white font-bold py-3 rounded-xl hover:bg-emerald-600 shadow-lg shadow-emerald-200 transition-colors flex justify-center items-center gap-2"
              >
                <Search size={18} /> Xem Dự án
              </button>
              <button 
  onClick={() => {
    window.dispatchEvent(new CustomEvent('TRIGGER_EDIT', { detail: timelineActionTask }));
    setTimelineActionTask(null);
  }}
  className="flex-1 bg-blue-600 text-white p-3 rounded-xl font-bold hover:bg-blue-700 transition-all flex items-center justify-center gap-2 shadow-sm"
>
  <Edit size={20} /> Chỉnh sửa
</button>
              <button 
                onClick={() => setTimelineActionTask(null)} 
                className="w-full bg-slate-100 text-slate-600 font-bold py-3 rounded-xl hover:bg-slate-200 transition-colors mt-2"
              >
                Hủy bỏ
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Bảng xác nhận Xóa 2 Lớp */}
      {deleteConfirmTask && (
        <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center animate-in fade-in">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-md w-full text-center space-y-6">
            <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto"><Trash2 size={32} /></div>
            <h3 className="text-2xl font-bold text-slate-800">
              {pendingDeleteIds.includes(deleteConfirmTask.id) ? 'Xác nhận xóa vĩnh viễn?' : 'Xác nhận xóa dự án?'}
            </h3>
            <p className="text-slate-500">
              {pendingDeleteIds.includes(deleteConfirmTask.id) 
                ? 'Dự án này sẽ bị xóa hoàn toàn khỏi hệ thống và Drive. KHÔNG THỂ KHÔI PHỤC!' 
                : 'Dự án sẽ được chuyển vào trạng thái chờ xóa. Bạn có chắc chắn muốn xóa?'}
            </p>
            <div className="flex gap-4 pt-4">
              <button onClick={() => setDeleteConfirmTask(null)} className="flex-1 bg-blue-900 text-white font-bold py-3 rounded-xl hover:bg-blue-800 transition-colors">
                {pendingDeleteIds.includes(deleteConfirmTask.id) ? 'Hủy xóa' : 'Hủy'}
              </button>
              <button 
                onClick={() => executeDelete(deleteConfirmTask, pendingDeleteIds.includes(deleteConfirmTask.id))} 
                className="flex-1 bg-red-500 text-white font-bold py-3 rounded-xl hover:bg-red-600 shadow-lg shadow-red-200 transition-colors"
              >
                {pendingDeleteIds.includes(deleteConfirmTask.id) ? 'Xóa vĩnh viễn' : 'Xóa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <aside className={cn("bg-white border-r border-slate-200 transition-all duration-300 flex flex-col z-20", isSidebarOpen ? "w-64" : "w-20")}>
        
        {/* NÚT BẤM ẨN DANH: NHÁY CHUỘT 5 LẦN VÀO ĐÂY ĐỂ MỞ BẢNG ĐĂNG NHẬP */}
        <div 
          className="p-6 flex items-center gap-3 border-b border-slate-100 cursor-pointer select-none group"
          title="Nháy đúp để mở Cài đặt Website"
          onDoubleClick={() => setShowSettings(true)}
          onClick={() => {
            if (workspace === 'private') return; // Đã đăng nhập rồi thì vô hiệu hóa
            setSecretClickCount(prev => prev + 1);
            if (secretClickCount >= 4) { // Bấm lần thứ 5
              setShowSettings(false);
              setShowPinModal(true);
              setSecretClickCount(0);
            }
            setTimeout(() => setSecretClickCount(0), 2000); // Reset nếu bấm quá chậm
          }}
        >
          <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0 shadow-sm transition-colors", workspace === 'private' ? "bg-emerald-500" : "bg-blue-600")}>
            {workspace === 'private' ? <Unlock size={18} /> : <LayoutDashboard size={20} />}
          </div>
          {isSidebarOpen && (
            <h1 className={cn("font-bold text-lg tracking-tight truncate transition-colors", workspace === 'private' ? "text-emerald-700" : "text-blue-900")}>
              {workspace === 'private' ? 'Tài Khoản Riêng' : 'KPI Manager'}
            </h1>
          )}
        </div>

        <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
          <SidebarItem icon={<CalendarDays size={20} />} label="Công việc hằng ngày" active={activeSection === 'cong-viec-hang-ngay'} onClick={() => setActiveSection('cong-viec-hang-ngay')} collapsed={!isSidebarOpen} />
          <SidebarItem icon={<CalendarRange size={20} />} label="Timeline công việc" active={activeSection === 'timeline'} onClick={() => setActiveSection('timeline')} collapsed={!isSidebarOpen} />
          <SidebarItem icon={<Plus size={20} />} label="Giao việc" active={activeSection === 'giao-viec'} onClick={() => setActiveSection('giao-viec')} collapsed={!isSidebarOpen} />
          <SidebarItem icon={<Share2 size={20} />} label="Social Media" active={activeSection === 'social-media'} onClick={() => setActiveSection('social-media')} collapsed={!isSidebarOpen} />
          <SidebarItem icon={<BarChart3 size={20} />} label="Đánh giá công việc" active={activeSection === 'danh-gia'} onClick={() => setActiveSection('danh-gia')} collapsed={!isSidebarOpen} />
          <SidebarItem icon={<Search size={20} />} label="Tìm kiếm" active={activeSection === 'search'} onClick={() => setActiveSection('search')} collapsed={!isSidebarOpen} />
        </nav>

        {/* NÚT ĐĂNG XUẤT VÀ ĐỔI PIN (CHỈ HIỆN KHI ĐÃ ĐĂNG NHẬP ẨN) */}
        {workspace === 'private' && (
          <div className="p-4 border-t border-slate-100 flex flex-col gap-2">
            <button 
              onClick={() => setShowChangePinModal(true)}
              className={cn("w-full flex items-center gap-3 p-3 rounded-xl transition-all duration-200 text-emerald-600 hover:bg-emerald-50 font-semibold", !isSidebarOpen && "justify-center")}
              title="Đổi mã PIN"
            >
              <KeyRound size={20} />
              {isSidebarOpen && <span>Đổi mã PIN</span>}
            </button>
            <button 
              onClick={() => {
                setWorkspace('public');
                showToast('Đã đăng xuất, trở về chế độ Khách', 'success');
              }}
              className={cn("w-full flex items-center gap-3 p-3 rounded-xl transition-all duration-200 text-red-500 hover:bg-red-50 font-semibold", !isSidebarOpen && "justify-center")}
              title="Đăng xuất"
            >
              <LogOut size={20} />
              {isSidebarOpen && <span>Đăng xuất</span>}
            </button>
          </div>
        )}

        <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-4 border-t border-slate-100 flex items-center justify-center hover:bg-slate-50 transition-colors">
          {isSidebarOpen ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
        </button>
      </aside>

      {/* Main Content */}
      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-4 md:p-8 relative">
        <ActivityBell entries={activities} workspace={workspace} />

        <div className="fixed top-16 right-4 z-[999] flex flex-col gap-2">
          
          {/* Thanh Tiến độ Tải File */}
          {uploadProgress && (
            <div className="px-6 py-4 rounded-xl shadow-lg text-white font-medium flex flex-col gap-3 transition-all duration-300 animate-in slide-in-from-right-8 fade-in bg-blue-600 w-[350px]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span className="text-sm font-bold">Đang tải file lên Drive...</span>
                </div>
                <span className="text-xs font-bold bg-blue-800 px-2 py-1 rounded-lg">{uploadProgress.current}/{uploadProgress.total}</span>
              </div>
              <div className="w-full bg-blue-900/60 rounded-full h-2 overflow-hidden">
                <div className="bg-white h-full transition-all duration-300 rounded-full" style={{ width: `${uploadProgress.percentage}%` }}></div>
              </div>
              <div className="text-xs text-right opacity-90">{uploadProgress.percentage}% hoàn tất</div>
            </div>
          )}

          {toasts.map(toast => (
            <div 
              key={toast.id} 
              className={cn(
                "px-6 py-4 rounded-xl shadow-lg text-white font-medium flex items-center gap-4 transition-all duration-300",
                toast.isClosing ? "translate-x-full opacity-0" : "animate-in slide-in-from-right-8 fade-in",
                (toast.type === 'success' || toast.type === 'edit') ? "bg-emerald-500" : toast.type === 'cancel' ? "bg-slate-500" : "bg-red-500"
              )}
            >
              <div className="flex items-center gap-3">
                {toast.type === 'success' && <CheckCircle2 size={20} />}
                {toast.type === 'edit' && <Edit size={20} />}
                {toast.type === 'delete' && <Trash2 size={20} />}
                {toast.type === 'error' && <AlertCircle size={20} />}
                {toast.type === 'cancel' && <AlertCircle size={20} />}
                <span className={(toast.type === 'success' || toast.type === 'edit') ? "cursor-pointer hover:underline" : ""} onClick={() => { if (toast.type === 'success' || toast.type === 'edit') setActiveSection('cong-viec-hang-ngay'); }}>
                  {toast.message}
                </span>
              </div>
              {toast.type === 'delete' && toast.task && (
                <button onClick={() => handleUndo(toast.task!, toast.id)} className="px-3 py-1 bg-white/20 hover:bg-white/30 rounded-lg text-sm transition-colors whitespace-nowrap">Hoàn tác</button>
              )}
              {toast.type === 'cancel' && toast.task && (
                <button 
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('TRIGGER_EDIT', { detail: toast.task }));
                    setToasts(prev => prev.filter(t => t.id !== toast.id));
                  }}
                  className="px-3 py-1 bg-white/20 hover:bg-white/30 rounded-lg text-sm transition-colors whitespace-nowrap font-bold"
                >
                  Quay lại chỉnh sửa
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="max-w-[1440px] mx-auto">
          {activeSection === 'social-media' && <SocialMedia key={workspace} workspace={workspace} tasks={tasks} onAdd={addTask} onUpdate={updateTask} onDelete={deleteTask} showToast={showToast} onDoubleClickTask={setDoubleClickTask} />}
          {activeSection === 'giao-viec' && <GiaoViec tasks={tasks} onAdd={addTask} onDelete={deleteTask} onUpdate={updateTask} showToast={showToast} onDoubleClickTask={setDoubleClickTask} />}
          {activeSection === 'cong-viec-hang-ngay' && <CongViecHangNgay tasks={tasks} onUpdate={updateTask} onDoubleClickTask={setDoubleClickTask} />}
          {activeSection === 'timeline' && <TimelineCongViec tasks={tasks} onSelectTask={(id) => {
            const taskToView = tasks.find(t => t.id === id);
            if (taskToView) window.dispatchEvent(new CustomEvent('TRIGGER_VIEW', { detail: taskToView }));
          }} onDoubleClickTask={setTimelineActionTask} onUpdate={updateTask} showToast={showToast} />}
          {activeSection === 'danh-gia' && <DanhGiaCongViec tasks={tasks} />}
          {activeSection === 'search' && <SearchSection tasks={tasks} selectedId={selectedTaskId} onClearSelection={() => setSelectedTaskId(null)} onDelete={deleteTask} />}
        </div>
        {/* KHUNG MODAL TOÀN CẦU SẼ HIỆN LÊN Ở ĐÂY */}
      {globalEditTask && (
        <GlobalEditModal 
          task={globalEditTask} 
          onClose={() => setGlobalEditTask(null)} 
          onUpdate={updateTask} 
          onDelete={deleteTask} 
          showToast={showToast} 
        />
      )}
        {/* KHUNG XEM CHI TIẾT TOÀN CẦU SẼ HIỆN LÊN Ở ĐÂY */}
{globalViewTask && (
  <GlobalViewModal 
    task={globalViewTask} 
    onClose={() => setGlobalViewTask(null)}
    onDelete={deleteTask}
  />
)}
      {/* BẢNG CÀI ĐẶT WEBSITE (nháy đúp logo KPI) */}
      {showSettings && (
        <SettingsModal
          settings={notifySettings}
          onChange={updateNotifySettings}
          onClose={() => setShowSettings(false)}
          onTest={(delayMs) => { if (delayMs > 0) setTimeout(() => fireDailyNotification.current(), delayMs); else fireDailyNotification.current(); }}
          isPrivate={workspace === 'private'}
          push={{ status: pushStatus, error: pushError, onEnable: () => enablePush(), onDisable: disablePush }}
        />
      )}

      {/* HỎI QUYỀN THÔNG BÁO LẦN ĐẦU TRUY CẬP */}
      {showNotifyPrompt && workspace === 'public' && (
        <div className="fixed bottom-6 right-6 z-[998] bg-white rounded-2xl shadow-2xl border border-blue-100 p-5 w-[340px] animate-in slide-in-from-bottom-8 fade-in">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center shrink-0"><Bell size={20} /></div>
            <div>
              <p className="font-bold text-slate-800">Bật thông báo công việc?</p>
              <p className="text-sm text-slate-500 mt-1">Nhận tổng số công việc hằng ngày vào các giờ bạn chọn. Có thể chỉnh trong Cài đặt (nháy đúp vào logo KPI).</p>
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={() => answerNotifyPrompt(false)} className="flex-1 bg-slate-100 text-slate-600 font-bold py-2 rounded-xl hover:bg-slate-200 transition-colors">Để sau</button>
            <button onClick={() => answerNotifyPrompt(true)} className="flex-[2] bg-blue-600 text-white font-bold py-2 rounded-xl hover:bg-blue-700 transition-colors">Cho phép</button>
          </div>
        </div>
      )}

      {/* MODAL NHẬP MÃ PIN (CÁNH CỬA ẨN) */}
      {showPinModal && (
        <div className="fixed inset-0 z-[999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-sm w-full space-y-6 text-center">
            <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mx-auto"><Lock size={32} /></div>
            <div>
              <h3 className="text-2xl font-bold text-slate-800">Chế độ Private</h3>
              <p className="text-slate-500 text-sm mt-1">Nhập mã PIN để mở khóa</p>
            </div>
            <input 
              type="password" autoFocus
              value={pinInput}
              onChange={e => setPinInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') unlockPrivate(); }}
              className="w-full text-center text-2xl tracking-[0.5em] font-black p-4 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/20 outline-none transition-all"
              placeholder="••••"
            />
            <div className="flex gap-3">
              <button onClick={() => { setShowPinModal(false); setPinInput(''); }} className="flex-1 bg-slate-100 text-slate-600 font-bold py-3 rounded-xl hover:bg-slate-200 transition-colors">Đóng</button>
              <button 
                onClick={unlockPrivate}
                className="flex-[2] bg-blue-600 text-white font-bold py-3 rounded-xl hover:bg-blue-700 shadow-md transition-all"
              >
                Mở khóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ĐỔI MÃ PIN */}
      {showChangePinModal && (
        <div className="fixed inset-0 z-[999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-sm w-full space-y-6 text-center">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto"><KeyRound size={32} /></div>
            <div>
              <h3 className="text-2xl font-bold text-slate-800">Đổi mã PIN</h3>
              <p className="text-slate-500 text-sm mt-1">Nhập mã PIN bí mật mới của bạn</p>
            </div>
            <input 
              type="text" autoFocus
              value={newPinInput}
              onChange={e => setNewPinInput(e.target.value)}
              className="w-full text-center text-2xl tracking-widest font-black p-4 rounded-xl border-2 border-slate-200 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/20 outline-none transition-all"
              placeholder="Nhập PIN mới"
            />
            <div className="flex gap-3">
              <button onClick={() => { setShowChangePinModal(false); setNewPinInput(''); }} className="flex-1 bg-slate-100 text-slate-600 font-bold py-3 rounded-xl hover:bg-slate-200 transition-colors">Hủy</button>
              <button 
                onClick={async () => {
                  if (!newPinInput.trim()) return showToast('Mã PIN không được để trống', 'error');
                  await supabase.from('app_settings').update({ value: newPinInput }).eq('key', 'admin_pin');
                  setShowChangePinModal(false); setNewPinInput('');
                  showToast('Đã lưu mã PIN mới thành công!', 'success');
                }}
                className="flex-[2] bg-emerald-600 text-white font-bold py-3 rounded-xl hover:bg-emerald-700 shadow-md transition-all"
              >
                Lưu PIN
              </button>
            </div>
          </div>
        </div>
      )}
      </main>
    </div>
  );
}
function SidebarItem({ icon, label, active, onClick, collapsed }: { 
  icon: React.ReactNode; 
  label: string; 
  active: boolean; 
  onClick: () => void;
  collapsed: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={cn(
        "w-full flex items-center gap-3 p-3 rounded-xl transition-all duration-200",
        active 
          ? "bg-blue-50 text-blue-600 font-semibold shadow-sm" 
          : "text-slate-500 hover:bg-slate-50 hover:text-slate-700",
        collapsed && "justify-center"
      )}
    >
      {icon}
      {!collapsed && <span className="truncate">{label}</span>}
    </button>
  );
}
// --- COMPONENT RÚT GỌN CHỮ (TIÊU ĐỀ / NỘI DUNG / GHI CHÚ) ---
// Ép text vào 2 dòng, mở rộng ngang 30% và KHÓA KÉO THẢ khi mở rộng
function ExpandableCell({ text, isTitle = false }: { text: string, isTitle?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  
  if (!text) return <span className="text-slate-400 italic text-sm">Trống</span>;

  // Thuật toán can thiệp DOM: Khóa/Mở khóa khả năng kéo của thẻ <tr> chứa nó
  const handleToggleDrag = (isExpandedState: boolean, target: any) => {
    const tr = target.closest('tr'); // Tìm ngược lên thẻ tr bọc ngoài cùng
    if (tr) {
      // Nếu đang mở rộng -> Ép tr thành draggable="false", ngược lại là "true"
      tr.setAttribute('draggable', isExpandedState ? 'false' : 'true');
    }
  };

  return (
    <div
      className="group cursor-pointer w-full"
      style={{ maxWidth: isTitle ? '300px' : '340px' }}
      onClick={(e) => { 
        e.stopPropagation(); 
        const newState = !expanded;
        setExpanded(newState); 
        handleToggleDrag(newState, e.currentTarget); // Khóa/Mở khi click
      }}
      onMouseEnter={(e) => {
        // Đảm bảo khi rê chuột vào khu vực đang mở rộng thì tuyệt đối không bị kéo
        if (expanded) handleToggleDrag(true, e.currentTarget);
      }}
      onMouseLeave={(e) => {
        // Khi chuột rời khỏi ô chữ này, tự động trả lại khả năng kéo thả cho dòng
        handleToggleDrag(false, e.currentTarget);
      }}
    >
      <div className={cn(
        "text-sm break-words transition-all duration-200",
        !expanded ? "line-clamp-2 overflow-hidden" : "whitespace-pre-wrap cursor-text", // Thêm cursor-text để báo hiệu có thể copy chữ
        isTitle ? "font-bold text-blue-900" : "text-slate-700"
      )}>
        {text}
      </div>
      {text.length > 40 && (
        <div className={cn(
          "flex justify-center mt-0.5 transition-opacity text-blue-400",
          expanded ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        )}>
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </div>
      )}
    </div>
  );
}
// ==========================================
// HÀM MÀU SẮC TRẠNG THÁI - ĐỒNG BỘ VỚI CÔNG VIỆC HẰNG NGÀY
// ==========================================
function getStatusColor(status: string): string {
  switch (status) {
    case 'IN_PROGRESS': return 'bg-orange-100 text-orange-800 border-orange-200';
    case 'REVIEW':      return 'bg-purple-100 text-purple-800 border-purple-200';
    case 'INFO':        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    case 'COMPLETED':   return 'bg-green-100 text-green-800 border-green-200';
    default:            return 'bg-slate-100 text-slate-600 border-slate-200'; // 'NEW'
  }
}

// ==========================================
// MÀU SẮC THƯƠNG HIỆU CÁC NỀN TẢNG
// ==========================================
const PLATFORM_COLORS: Record<string, { bg: string; light: string }> = {
  'Facebook': { bg: '#1877F2', light: '#E7F0FD' },
  'Zalo':     { bg: '#0068FF', light: '#E0EEFF' },
  'OA Zalo':  { bg: '#006AF5', light: '#E0EDFF' },
  'Tiktok':   { bg: '#010101', light: '#E8E8E8' },
  'Shopee':   { bg: '#EE4D2D', light: '#FDECE8' },
};

// ==========================================
// MODAL CHỌN NGÀY GIỜ ĐĂNG (SOCIAL MEDIA)
// ==========================================
function SchedulePickerModal({
  platform, initialDate, initialTime, pColor,
  onSave, onClear, onCancel
}: {
  platform: string; initialDate: string; initialTime: string;
  pColor: { bg: string; light: string };
  onSave: (date: string, time: string) => void;
  onClear: () => void;
  onCancel: () => void;
}) {
  const today = new Date();
  const [viewMonth, setViewMonth] = useState(() => initialDate ? parseISO(initialDate) : today);
  const [selDate, setSelDate] = useState(initialDate);
  const [selTime, setSelTime] = useState(initialTime);

  const timeSlots = useMemo(() => Array.from({ length: 48 }, (_, i) => {
    const h = Math.floor(i / 2).toString().padStart(2, '0');
    const m = i % 2 === 0 ? '00' : '30';
    return `${h}:${m}`;
  }), []);

  const calDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(viewMonth), { weekStartsOn: 1 });
    const end   = endOfWeek(endOfMonth(viewMonth),     { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [viewMonth]);

  const DAY_LABELS = ['T2','T3','T4','T5','T6','T7','CN'];

  return (
    <div className="fixed inset-0 z-[160] flex items-center justify-center p-4" onClick={onCancel}>
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" />
      <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden animate-in zoom-in-95 duration-200"
           onClick={e => e.stopPropagation()}>

        {/* Header nền màu thương hiệu */}
        <div className="px-6 py-4 flex items-center justify-between"
             style={{ backgroundColor: pColor.bg }}>
          <span className="text-white font-bold text-lg">{platform}</span>
          <span className="text-white/80 text-sm">
            {selDate ? format(parseISO(selDate), 'dd/MM/yyyy') : 'Chưa chọn ngày'}
            {selTime ? `  •  ${selTime}` : ''}
          </span>
        </div>

        <div className="p-5 flex gap-5">
          {/* LỊCH THÁNG */}
          <div className="flex-1">
            {/* Điều hướng tháng */}
            <div className="flex items-center justify-between mb-3">
              <button onClick={() => setViewMonth(subMonths(viewMonth, 1))}
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors">
                <ChevronLeft size={18} />
              </button>
              <span className="font-bold text-slate-700 text-sm">
                {format(viewMonth, 'MM/yyyy')}
              </span>
              <button onClick={() => setViewMonth(addMonths(viewMonth, 1))}
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors">
                <ChevronRight size={18} />
              </button>
            </div>

            {/* Tên ngày trong tuần */}
            <div className="grid grid-cols-7 mb-1">
              {DAY_LABELS.map(d => (
                <div key={d} className="text-center text-[10px] font-bold text-slate-400 py-1">{d}</div>
              ))}
            </div>

            {/* Các ô ngày */}
            <div className="grid grid-cols-7 gap-0.5">
              {calDays.map(day => {
                const iso = format(day, 'yyyy-MM-dd');
                const isThisMonth = isSameMonth(day, viewMonth);
                const isSelected  = selDate === iso;
                const isToday     = isSameDay(day, today);
                return (
                  <button
                    key={iso}
                    onClick={() => setSelDate(isSelected ? '' : iso)}
                    className={cn(
                      "w-full aspect-square rounded-lg text-xs font-bold transition-all",
                      !isThisMonth && "opacity-30",
                      isSelected  && "text-white shadow-md",
                      !isSelected && isToday && "ring-2 text-slate-700 bg-slate-50",
                      !isSelected && !isToday && "hover:bg-slate-100 text-slate-700"
                    )}
                    style={isSelected ? { backgroundColor: pColor.bg } : {}}
                  >
                    {format(day, 'd')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* DANH SÁCH GIỜ */}
          <div className="w-28 flex flex-col">
            <p className="text-xs font-bold text-slate-500 mb-2 text-center">Chọn giờ</p>
            <div className="flex-1 overflow-y-auto max-h-64 space-y-1 pr-1
                            scrollbar-thin scrollbar-thumb-slate-200">
              {timeSlots.map(t => (
                <button
                  key={t}
                  onClick={() => setSelTime(t === selTime ? '' : t)}
                  className={cn(
                    "w-full py-1.5 rounded-lg text-xs font-bold transition-all",
                    selTime === t ? "text-white shadow-sm" : "hover:bg-slate-100 text-slate-600"
                  )}
                  style={selTime === t ? { backgroundColor: pColor.bg } : {}}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Các nút hành động */}
        <div className="px-5 pb-5 flex gap-2">
          <button onClick={onCancel}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 transition-colors text-sm">
            Hủy
          </button>
          <button onClick={onClear}
                  className="flex-1 py-2.5 rounded-xl bg-red-50 text-red-500 font-bold hover:bg-red-100 transition-colors text-sm">
            Xóa ngày
          </button>
          <button
            onClick={() => { if (selDate) onSave(selDate, selTime); }}
            disabled={!selDate}
            className="flex-1 py-2.5 rounded-xl text-white font-bold transition-all text-sm disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
            style={{ backgroundColor: pColor.bg }}
          >
            Lưu
          </button>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// MỤC SOCIAL MEDIA (PHẦN 1: KHUNG & CÀI ĐẶT)
// ==========================================
function SocialMedia({ workspace, tasks, onAdd, onUpdate, onDelete, showToast, onDoubleClickTask }: any) {
  const [activeTab, setActiveTab] = useState<'list' | 'calendar'>('list');
  const [actionTask, setActionTask] = useState<any>(null);
  const [viewTask, setViewTask] = useState<any>(null);
  const [schedulePicker, setSchedulePicker] = useState<{
    task: any; platform: string; date: string; time: string;
  } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  
  // --- STATE BẢNG XUẤT EXCEL ---
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportCols, setExportCols] = useState<any>({});
  // Bộ nhớ lưu trữ dự án đang được bấm chọn trên Lịch để hiện ở Sidebar phải (1/3)
  const [selectedCalTask, setSelectedCalTask] = useState<any>(null);
  
  // Bộ nhớ lưu tháng đang chọn (mặc định là tháng hiện tại)
  const [selectedMonth, setSelectedMonth] = useState(() => format(new Date(), 'yyyy-MM'));
  
  // --- THÊM CHẾ ĐỘ KÉO THẢ (SWAP: Hoán đổi | INSERT: Chèn dồn) ---
  const [dragMode, setDragMode] = useState<'SWAP' | 'INSERT'>(() => {
    return localStorage.getItem(`smDragMode_${workspace}`) as 'SWAP' | 'INSERT' || 'SWAP';
  });
  useEffect(() => {
    localStorage.setItem(`smDragMode_${workspace}`, dragMode);
  }, [dragMode, workspace]);
  
  // --- BỘ NHỚ VÀ ĐỒNG BỘ CHO CHẾ ĐỘ XEM LỊCH (THÁNG / TUẦN) ---
  const [smCalViewMode, setSmCalViewMode] = useState<'month' | 'week'>('week');
  // Khi F5 sẽ mặc định lấy new Date() -> Trở về tháng/tuần hiện tại
  const [smCalCenterDate, setSmCalCenterDate] = useState(() => new Date());

  // 1. Khi đổi tuần/tháng trong Lịch -> Cập nhật tháng trên thanh Header để Danh sách khớp theo
  useEffect(() => {
    const newMonth = format(smCalCenterDate, 'yyyy-MM');
    if (selectedMonth !== newMonth) {
      setSelectedMonth(newMonth);
    }
  }, [smCalCenterDate]);

  // 2. Khi đổi tháng trên thanh Header -> Đồng bộ Lịch chạy theo tháng đó
  useEffect(() => {
    if (!selectedMonth) return;
    const currentCenterMonth = format(smCalCenterDate, 'yyyy-MM');
    if (currentCenterMonth !== selectedMonth) {
      setSmCalCenterDate(parseISO(`${selectedMonth}-01`));
    }
  }, [selectedMonth]);
  
 // --- BƯỚC 1.5: THUẬT TOÁN KÉO THẢ ĐỘC LẬP 2 KHU VỰC ---
  const dragTypeRef = useRef<'AREA1' | 'AREA2' | 'BOTH'>('BOTH');
  const [draggedItem, setDraggedItem] = useState<{idx: number, type: string} | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const handleDragStart = (e: any, index: number) => {
    setDraggedItem({ idx: index, type: dragTypeRef.current });
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: any, idx: number) => {
    e.preventDefault(); 
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIdx !== idx) setDragOverIdx(idx); // Bắt vị trí đang trỏ vào để vẽ viền đứt
  };

  const handleDrop = (e: any, dropIndex: number) => {
    e.preventDefault();
    setDragOverIdx(null);
    if (!draggedItem || draggedItem.idx === dropIndex) {
      setDraggedItem(null);
      return;
    }

    const dragIdx = draggedItem.idx;
    const dragType = draggedItem.type;

    if (dragMode === 'SWAP') {
      // --- CÁCH 1: HOÁN ĐỔI TRỰC TIẾP (SWAP) ---
      const draggedTask = smTasks[dragIdx];
      const targetTask = smTasks[dropIndex];

      let newDraggedTask = { ...draggedTask };
      let newTargetTask = { ...targetTask };

      const { note: dNote, smData: dSmData } = getSMData(draggedTask);
      const { note: tNote, smData: tSmData } = getSMData(targetTask);

      const dFormat = dSmData?.format || 'Hình ảnh';
      const tFormat = tSmData?.format || 'Hình ảnh';
      const dSchedules = dSmData?.schedules || [];
      const tSchedules = tSmData?.schedules || [];

      if (dragType === 'AREA2') {
        newDraggedTask.note = encodeSMData(dNote, { format: dFormat, schedules: tSchedules });
        newTargetTask.note = encodeSMData(tNote, { format: tFormat, schedules: dSchedules });
      } 
      else if (dragType === 'AREA1') {
        newDraggedTask.createdAt = targetTask.createdAt || targetTask.startDate;
        newTargetTask.createdAt = draggedTask.createdAt || draggedTask.startDate;
        newDraggedTask.note = encodeSMData(dNote, { format: dFormat, schedules: tSchedules });
        newTargetTask.note = encodeSMData(tNote, { format: tFormat, schedules: dSchedules });
      }
      else {
        newDraggedTask.createdAt = targetTask.createdAt || targetTask.startDate;
        newTargetTask.createdAt = draggedTask.createdAt || draggedTask.startDate;
      }

      onUpdate(newDraggedTask);
      onUpdate(newTargetTask);

    } else {
      // --- CÁCH 2: CHÈN VÀ DỒN XUỐNG (INSERT / PUSH DOWN) ---
      const minIdx = Math.min(dragIdx, dropIndex);
      const maxIdx = Math.max(dragIdx, dropIndex);
      
      // 1. Cắt lấy cụm dự án đang bị tác động đẩy lùi
      const affectedTasks = smTasks.slice(minIdx, maxIdx + 1);
      
      // 2. Trích xuất Timestamps và Lịch nguyên bản theo đúng thứ tự gốc để làm khuôn
      const originalTimestamps = affectedTasks.map((t: any) => t.createdAt || t.startDate);
      const originalSchedules = affectedTasks.map((t: any) => {
        const { smData } = getSMData(t);
        return smData?.schedules || [];
      });
      
      const relDrag = dragIdx - minIdx;
      const relDrop = dropIndex - minIdx;

      if (dragType === 'AREA2') {
        // CHỈ KÉO LỊCH (Khu vực 2): Dự án đứng im, Lịch dồn xuống
        const newOrderedSchedules = [...originalSchedules];
        const movedSchedule = newOrderedSchedules.splice(relDrag, 1)[0];
        newOrderedSchedules.splice(relDrop, 0, movedSchedule);
        
        // Ghi đè lịch mới dồn vào mảng dự án đứng im
        affectedTasks.forEach((task: any, index: number) => {
          let newTask = { ...task };
          const { note, smData } = getSMData(task);
          const format = smData?.format || 'Hình ảnh';
          
          newTask.note = encodeSMData(note, { format, schedules: newOrderedSchedules[index] });
          onUpdate(newTask);
        });
      } else {
        // KÉO DỰ ÁN HOẶC CẢ HÀNG (Khu vực 1 / BOTH): Dự án dồn xuống, cập nhật lại Timestamps
        const newOrderedTasks = [...affectedTasks];
        const movedTask = newOrderedTasks.splice(relDrag, 1)[0];
        newOrderedTasks.splice(relDrop, 0, movedTask);
        
        newOrderedTasks.forEach((task: any, index: number) => {
          let newTask = { ...task };
          const { note, smData } = getSMData(task);
          const format = smData?.format || 'Hình ảnh';
          
          // Ép Timestamp gốc vào vị trí mới để bảng sắp xếp đẩy dòng xuống
          newTask.createdAt = originalTimestamps[index];
          
          if (dragType === 'AREA1') {
            // AREA1: Nếu chỉ kéo Dự án, Dự án tới vị trí mới sẽ nhận lại Lịch cũ của vị trí đó
            newTask.note = encodeSMData(note, { format, schedules: originalSchedules[index] });
          }
          // NẾU BOTH (Kéo cả hàng): Không can thiệp lịch, dự án mang theo lịch của chính nó đi
          
          onUpdate(newTask);
        });
      }
    }

    setDraggedItem(null);
  };

  // Trạng thái Cài đặt Cột (CÁCH LY THEO TÀI KHOẢN)
const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(() => {
  const savedCols = localStorage.getItem(`smVisibleCols_${workspace}`);
  if (savedCols) {
    try { return JSON.parse(savedCols); } catch (e) {}
  }
  return { 'Tiến độ': true, 'Nội dung': true, 'Ghi chú': true, 'Facebook': true, 'Zalo': true, 'OA Zalo': true, 'Tiktok': true, 'Shopee': true };
});

useEffect(() => {
  localStorage.setItem(`smVisibleCols_${workspace}`, JSON.stringify(visibleCols));
}, [visibleCols, workspace]);

// Trạng thái Quy tắc xếp lịch chéo (CÁCH LY THEO TÀI KHOẢN)
const [autoSchedule, setAutoSchedule] = useState<AutoSchedule>(() => {
  const savedAuto = localStorage.getItem(`smAutoSchedule_${workspace}`);
  if (savedAuto) {
    try { return JSON.parse(savedAuto); } catch (e) {}
  }
  return { enabled: false, mainPlatform: 'Facebook', subPlatforms: [] };
});

useEffect(() => {
  localStorage.setItem(`smAutoSchedule_${workspace}`, JSON.stringify(autoSchedule));
}, [autoSchedule, workspace]);

const platforms = ['Facebook', 'Zalo', 'OA Zalo', 'Tiktok', 'Shopee'];

// Lọc dữ liệu theo THÁNG và sắp xếp từ cũ nhất đến mới nhất
  const smTasks = useMemo(() => {
    let filtered = tasks.filter((t: any) => getSMData(t).smData !== null);
    
    // LỌC THEO THÁNG ĐANG CHỌN (áp dụng chung cho cả Tab Danh Sách và Tab Kế Hoạch)
    if (selectedMonth) {
      filtered = filtered.filter((t: any) => {
        const { smData } = getSMData(t);
        // 1. Kiểm tra xem có lịch đăng nào rơi vào tháng này không
        const hasScheduleInMonth = smData?.schedules?.some((s: any) => s.date && s.date.startsWith(selectedMonth));
        // 2. Nếu chưa có lịch đăng, kiểm tra xem dự án được tạo hoặc có deadline trong tháng này không
        const baseDate = t.createdAt || t.startDate || t.deadline || '';
        const isCreatedInMonth = baseDate.startsWith(selectedMonth);
        
        return hasScheduleInMonth || isCreatedInMonth;
      });
    }

    return filtered.sort((a: any, b: any) => {
      const dateA = new Date(a.createdAt || a.startDate).getTime();
      const dateB = new Date(b.createdAt || b.startDate).getTime();
      return dateA - dateB; 
    });
  }, [tasks, selectedMonth]);
  // --- LOGIC PHẦN 3: XỬ LÝ FORM & LỊCH ---
  const [showAddModal, setShowAddModal] = useState(false);
  const [formData, setFormData] = useState({ project: '', description: '', format: 'Hình ảnh', note: '', deadline: '', files: [] as string[] });

  // Hàm xử lý file đính kèm cho Social Media
  const processSMFiles = (files: FileList) => {
    if (!files) return;
    Array.from(files).forEach((file: File) => {
      const reader = new FileReader();
      reader.onloadend = () => setFormData(prev => ({ ...prev, files: [...prev.files, (reader.result as string) + "|||" + file.name] }));
      reader.readAsDataURL(file);
    });
  };

  // Nhận file kéo thả toàn màn hình (giống GiaoViec)
  useEffect(() => {
    const handleGlobalDrop = (e: any) => {
      if (!document.getElementById('global-edit-form')) processSMFiles(e.detail);
    };
    window.addEventListener('GLOBAL_FILE_DROP', handleGlobalDrop);
    return () => window.removeEventListener('GLOBAL_FILE_DROP', handleGlobalDrop);
  }, []);

  return (
    <div className="space-y-6 h-full flex flex-col relative animate-in fade-in duration-500">
      
      {/* 1. THANH HEADER (TAB & NÚT BÁNH RĂNG) */}
      <div className="flex items-center justify-between shrink-0 bg-white p-4 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex gap-2 p-1 bg-slate-100 rounded-xl">
          <button onClick={() => setActiveTab('list')} className={cn("px-6 py-2.5 rounded-lg font-bold transition-all", activeTab === 'list' ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:bg-slate-200")}>Danh sách Dự án</button>
          <button onClick={() => setActiveTab('calendar')} className={cn("px-6 py-2.5 rounded-lg font-bold transition-all", activeTab === 'calendar' ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:bg-slate-200")}>Kế Hoạch Dự Án</button>
        </div>

       {/* BỘ LỌC THÁNG (CÓ MŨI TÊN CHUYỂN NHANH) */}
        <div className="flex items-center gap-2 bg-blue-50 px-3 py-2 rounded-xl border border-blue-100 shadow-inner">
          <CalendarDays size={18} className="text-blue-600 hidden md:block" />
          <span className="text-sm font-bold text-blue-800 hidden md:block mr-1">Tháng làm việc:</span>
          
          <button 
            onClick={() => {
              const current = selectedMonth ? parseISO(`${selectedMonth}-01`) : new Date();
              setSelectedMonth(format(subMonths(current, 1), 'yyyy-MM'));
            }}
            className="p-1.5 hover:bg-blue-200 text-blue-700 rounded-lg transition-colors shadow-sm bg-white border border-blue-100 active:scale-95"
            title="Tháng trước"
          >
            <ChevronLeft size={16} />
          </button>

          <input 
            type="month" 
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="bg-white border border-blue-200 text-blue-900 text-sm font-bold rounded-lg px-2 py-1 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-sm hover:border-blue-300 transition-colors"
          />

          <button 
            onClick={() => {
              const current = selectedMonth ? parseISO(`${selectedMonth}-01`) : new Date();
              setSelectedMonth(format(addMonths(current, 1), 'yyyy-MM'));
            }}
            className="p-1.5 hover:bg-blue-200 text-blue-700 rounded-lg transition-colors shadow-sm bg-white border border-blue-100 active:scale-95"
            title="Tháng sau"
          >
            <ChevronRight size={16} />
          </button>
        </div>
        
        <div className="flex items-center gap-4">
          
          {/* NÚT CÔNG TẮC ĐỔI CHẾ ĐỘ KÉO THẢ */}
          <button 
            onClick={() => setDragMode(prev => prev === 'SWAP' ? 'INSERT' : 'SWAP')}
            className={cn(
              "py-2.5 rounded-xl border transition-all shadow-sm font-bold text-sm flex items-center justify-center gap-2 active:scale-95 w-[180px] shrink-0",
              dragMode === 'SWAP' 
                ? "bg-white text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-blue-600" 
                : "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
            )}
            title="Nhấn để đổi cách thức xếp lịch"
          >
            {dragMode === 'SWAP' ? (
              <><ArrowLeftRight size={18}/> Đổi vị trí</>
            ) : (
              <><ArrowDownUp size={18}/> Chèn dồn xuống</>
            )}
          </button>

         {/* NÚT XUẤT EXCEL */}
          <button 
            onClick={() => {
              setExportCols({ ...visibleCols }); // Mặc định tự động chọn các cột đang hiển thị
              setShowExportModal(true);
            }} 
            className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-200 hover:bg-emerald-100 hover:text-emerald-700 transition-colors shadow-sm active:scale-95 flex items-center gap-2 font-bold text-sm" 
            title="Xuất báo cáo Excel"
          >
            <Download size={18} /> <span className="hidden sm:block">Xuất Excel</span>
          </button>

          <button onClick={() => setShowSettings(true)} className="p-3 bg-slate-50 text-slate-600 rounded-xl border border-slate-200 hover:bg-slate-100 hover:text-blue-600 transition-colors shadow-sm active:scale-95" title="Cài đặt hiển thị & Tự động">
            <Settings size={20} />
          </button>
        </div>
      </div>

      {/* 2. KHU VỰC HIỂN THỊ CHÍNH */}
      <div className="flex-1 bg-white rounded-3xl shadow-xl border border-blue-100 overflow-hidden flex flex-col">
        
        {/* TAB 1: DANH SÁCH DỰ ÁN */}
        {activeTab === 'list' && (
          <div className="flex-1 flex flex-col h-full">
            <div className="flex-1 overflow-auto">
             <table className="w-full text-left border-collapse">
             <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200 shadow-sm">
               <tr>
                 {/* KHU VỰC TRÁI (THÔNG TIN) */}
                 {visibleCols['Tiến độ'] && <th className="p-3 font-bold text-slate-600 text-sm whitespace-nowrap w-32">Tiến độ</th>}
                 <th className="p-3 font-bold text-slate-600 text-sm w-10 text-center">STT</th>
                 <th className="p-3 font-bold text-slate-600 text-sm min-w-[220px]">Dự án</th>
              {visibleCols['Nội dung'] && <th className="p-3 font-bold text-slate-600 text-sm min-w-[360px]">Nội dung</th>}
                 <th className="p-3 font-bold text-slate-600 text-sm w-14 text-center">Link</th>
                 {visibleCols['Ghi chú'] && <th className="p-3 font-bold text-slate-600 text-sm min-w-[100px] w-[100px]">Ghi chú</th>}
                 <th className="p-3 font-bold text-slate-600 text-sm whitespace-nowrap w-24">Định dạng</th>

                 {/* KHU VỰC PHẢI (NỀN TẢNG - Đã thu nhỏ 40%) */}
                 {platforms.map(p => visibleCols[p as keyof typeof visibleCols] && (
                   <th key={p} className="p-2 font-bold text-slate-600 text-[11px] text-center border-l border-slate-200 min-w-[55px] w-[55px]">{p}</th>
                 ))}

                 {/* THANH KÉO THẢ */}
                 <th className="p-3 font-bold text-slate-600 text-sm w-10 text-center">≡</th>
               </tr>
             </thead>
             <tbody>
               {smTasks.map((task: any, idx: number) => {
                 const { note, smData } = getSMData(task);
                 const rowBg = idx % 2 === 0 ? 'bg-white' : 'bg-blue-50/40';
                 
                 // Thuật toán Vẽ viền thông minh & Hiệu ứng Xem trước (Live Preview)
                 const isDraggingThisRow = draggedItem?.idx === idx;
                 const isDragOverThisRow = dragOverIdx === idx;
                 const dragType = draggedItem?.type;
                 const visiblePlatforms = platforms.filter(p => visibleCols[p as keyof typeof visibleCols]);
                 
                 // --- TOÁN TỬ HIỆU ỨNG XEM TRƯỚC (PREVIEW LOGIC) ---
                 let isAffected = false; // Nhận diện các dòng bị dồn xuống
                 let insertLineClass = ""; // Đường nét đứt chỉ thị vị trí chèn
                 
                 if (draggedItem && dragOverIdx !== null && dragType) {
                   if (dragMode === 'SWAP') {
                     // Chế độ SWAP: Chỉ dòng mục tiêu bị ảnh hưởng
                     if (isDragOverThisRow) isAffected = true;
                   } else {
                     // Chế độ INSERT: Các dòng nằm giữa điểm Kéo và điểm Thả sẽ bị dồn
                     const minIdx = Math.min(draggedItem.idx, dragOverIdx);
                     const maxIdx = Math.max(draggedItem.idx, dragOverIdx);
                     if (idx >= minIdx && idx <= maxIdx && !isDraggingThisRow) {
                       isAffected = true;
                     }
                     
                     // Tạo đường cắt ngang đứt nét tại vị trí chèn
                     if (isDragOverThisRow) {
                       if (draggedItem.idx > dragOverIdx) {
                         // Kéo từ dưới lên -> Chèn TRÊN dòng hiện tại
                         insertLineClass = "border-t-2 border-dashed border-blue-600 shadow-[inset_0_4px_4px_-4px_rgba(37,99,235,0.5)]";
                       } else {
                         // Kéo từ trên xuống -> Chèn DƯỚI dòng hiện tại
                         insertLineClass = "border-b-2 border-dashed border-blue-600 shadow-[inset_0_-4px_4px_-4px_rgba(37,99,235,0.5)]";
                       }
                     }
                   }
                 }

                 const getCellBorder = (cellArea: 'AREA1' | 'AREA2' | 'HANDLE', colName: string) => {
                   if (!dragType) return ""; 

                   const isBoth = dragType === 'BOTH';
                   let isActiveArea = false;
                   let isFirst = false;
                   let isLast = false;

                   // 1. Xác định Vùng đang được tương tác (Khu 1, Khu 2 hay Cả hai)
                   if (isBoth) {
                     isActiveArea = true;
                     isFirst = visibleCols['Tiến độ'] ? colName === 'Tiến độ' : colName === 'STT';
                     isLast = colName === 'HANDLE';
                   } else if (dragType === 'AREA1' && cellArea === 'AREA1') {
                     isActiveArea = true;
                     isFirst = visibleCols['Tiến độ'] ? colName === 'Tiến độ' : colName === 'STT';
                     isLast = colName === 'Định dạng';
                   } else if (dragType === 'AREA2' && cellArea === 'AREA2') {
                     isActiveArea = true;
                     isFirst = colName === visiblePlatforms[0];
                     isLast = colName === visiblePlatforms[visiblePlatforms.length - 1];
                   }

                   // 2. Làm mờ toàn bộ các Vùng KHÔNG ĐƯỢC TƯƠNG TÁC
                   if (!isActiveArea) return "opacity-30 grayscale transition-all duration-300";

                   // 3. Xây dựng Hiệu ứng cho Vùng ĐANG ĐƯỢC TƯƠNG TÁC
                   let cls = "transition-all duration-300 relative z-10 ";
                   
                   if (isDraggingThisRow) {
                      // Cục đang được cầm: Nổi bóp bóng, viền xanh liền mạch, phóng to nhẹ
                      cls += "border-y-2 border-solid border-blue-500 bg-blue-100/90 shadow-xl scale-[1.01] z-30 ";
                   } else if (isDragOverThisRow) {
                      // Cục đang bị trỏ chuột vào (Điểm rơi đích)
                      if (dragMode === 'SWAP') {
                        // SWAP: Đổi màu cam đứt nét, báo hiệu "Sẽ bị hoán đổi"
                        cls += "border-y-2 border-dashed border-orange-500 bg-orange-50/80 z-20 ";
                      } else {
                        // INSERT: Nền xanh nhạt, hiện đường nét đứt chỉ thị điểm chèn
                        cls += `bg-blue-50/60 ${insertLineClass} z-20 `;
                      }
                   } else if (isAffected && dragMode === 'INSERT') {
                      // Các cục bị đẩy dồn: Thu nhỏ nhẹ, đổi màu xám báo hiệu "Đang nhường chỗ"
                      cls += "bg-slate-50/80 scale-[0.98] opacity-70 z-0 ";
                   }

                   // 4. Ép xóa các vách ngăn nội bộ để tạo thành Khối liền mạch
                   if (isDraggingThisRow || (isDragOverThisRow && dragMode === 'SWAP')) {
                     if (isFirst) cls += "border-l-2 "; else cls += "border-l-0 ";
                     if (isLast) cls += "border-r-2 "; else cls += "border-r-0 ";
                   } else if (isDragOverThisRow && dragMode === 'INSERT') {
                     if (isFirst) cls += "border-l-2 border-l-blue-500 "; else cls += "border-l-0 ";
                     if (isLast) cls += "border-r-2 border-r-blue-500 "; else cls += "border-r-0 ";
                   }

                   return cls;
                 };

                 return (
                   <tr 
                     key={task.id} 
                     draggable 
                     onDragStart={(e) => handleDragStart(e, idx)}
                     onDragOver={(e) => handleDragOver(e, idx)}
                     onDrop={(e) => handleDrop(e, idx)}
                     onDragEnd={() => { setDraggedItem(null); setDragOverIdx(null); }}
                     onDoubleClick={() => setActionTask(task)} 
                     className={cn("border-b border-slate-100 transition-all cursor-pointer group relative", rowBg)}
                   >

                     {/* ======= KHU VỰC 1: THÔNG TIN DỰ ÁN ======= */}
                     {visibleCols['Tiến độ'] && (
                       <td className={cn("p-2 align-top", getCellBorder('AREA1', 'Tiến độ'))} onMouseEnter={() => dragTypeRef.current = 'AREA1'} onDoubleClick={(e) => e.stopPropagation()}>
                         <select 
                           value={task.status || 'NEW'} 
                           onChange={(e) => onUpdate({ ...task, status: e.target.value, note: task.note })}
                           className={cn("w-full p-1.5 text-xs font-bold rounded-md border focus:ring-2 outline-none cursor-pointer shadow-sm transition-colors", getStatusColor(task.status || 'NEW'))}
                         >
                           <option value="NEW" className="bg-white text-slate-800">Dự án mới</option>
                           <option value="INFO" className="bg-white text-slate-800">Tìm thông tin</option>
                           <option value="IN_PROGRESS" className="bg-white text-slate-800">Đang thực hiện</option>
                           <option value="REVIEW" className="bg-white text-slate-800">Chờ xác nhận</option>
                           <option value="COMPLETED" className="bg-white text-slate-800">Hoàn thành</option>
                         </select>
                       </td>
                     )}
                     <td className={cn("p-2 text-center font-bold text-slate-400 align-top", getCellBorder('AREA1', 'STT'))} onMouseEnter={() => dragTypeRef.current = 'AREA1'}>{idx + 1}</td>

                     <td className={cn("p-2 align-top", getCellBorder('AREA1', 'Dự án'))} onMouseEnter={() => dragTypeRef.current = 'AREA1'}><ExpandableCell text={task.project} isTitle={true} /></td>
                     {visibleCols['Nội dung'] && <td className={cn("p-2 align-top", getCellBorder('AREA1', 'Nội dung'))} onMouseEnter={() => dragTypeRef.current = 'AREA1'}><ExpandableCell text={task.description} /></td>}

                     <td className={cn("p-2 align-top text-center", getCellBorder('AREA1', 'Link'))} onMouseEnter={() => dragTypeRef.current = 'AREA1'} onDoubleClick={(e) => e.stopPropagation()}>
                       {task.files?.length > 0 ? (
                         <div className="flex flex-wrap gap-1 justify-center">
                           {task.files.map((fileData: string, fi: number) => {
                             const url = fileData.includes('|||') ? fileData.split('|||')[0] : fileData;
                             const name = fileData.includes('|||') ? fileData.split('|||')[1] : `File ${fi + 1}`;
                             return (
                               <a key={fi} href={url} target="_blank" rel="noopener noreferrer"
                                  title={name}
                                  className="inline-flex items-center justify-center p-1.5 bg-blue-100 text-blue-700 rounded-lg shadow-sm hover:bg-blue-200 transition-colors">
                                 <Paperclip size={13} />
                               </a>
                             );
                           })}
                         </div>
                       ) : <span className="text-slate-300">-</span>}
                     </td>

                     {visibleCols['Ghi chú'] && <td className={cn("p-2 align-top", getCellBorder('AREA1', 'Ghi chú'))} onMouseEnter={() => dragTypeRef.current = 'AREA1'}><ExpandableCell text={note} /></td>}

                     <td className={cn("p-2 align-top", getCellBorder('AREA1', 'Định dạng'))} onMouseEnter={() => dragTypeRef.current = 'AREA1'} onDoubleClick={(e) => e.stopPropagation()}>
                        <select 
                           value={smData?.format || 'Hình ảnh'} 
                           onChange={(e) => {
                             const newFormat = e.target.value;
                             const currentData = smData || { format: 'Hình ảnh', schedules: [] };
                             currentData.format = newFormat as any;
                             const hasZalo = currentData.schedules.some((s: any) => s.platform === 'Zalo' || s.platform === 'OA Zalo');
                             const kpiLevel = Math.min(5, (newFormat === 'Video' ? 3 : 2) + (hasZalo ? 1 : 0));
                             onUpdate({ ...task, note: encodeSMData(note, currentData), kpiLevel });
                           }}
                           className={cn(
                             "w-full p-1.5 text-xs font-bold rounded-md border focus:ring-2 outline-none cursor-pointer shadow-sm transition-colors",
                             (smData?.format || 'Hình ảnh') === 'Video'
                               ? "bg-orange-50 text-orange-700 border-orange-200 focus:ring-orange-400"
                               : "bg-emerald-50 text-emerald-700 border-emerald-200 focus:ring-emerald-400"
                           )}
                        >
                           <option value="Hình ảnh">Hình ảnh</option>
                           <option value="Video">Video</option>
                        </select>
                     </td>

                     {/* ======= KHU VỰC 2: CÁC NỀN TẢNG ======= */}
                     {platforms.map(p => {
                       if (!visibleCols[p as keyof typeof visibleCols]) return null;
                       const schedule = smData?.schedules.find((s: any) => s.platform === p);
                       const hasDate = !!(schedule?.date);
                       const pColor = PLATFORM_COLORS[p];
                       const activeBorder = getCellBorder('AREA2', p);
                       const hasBlueBg = activeBorder.includes('bg-blue');
                       return (
                         <td
                           key={p}
                           className={cn("p-1 border-l border-slate-100 text-center align-top transition-colors", activeBorder)}
                           style={hasDate && !hasBlueBg ? { backgroundColor: pColor?.light } : {}}
                           onMouseEnter={() => dragTypeRef.current = 'AREA2'}
                           onDoubleClick={(e) => e.stopPropagation()}
                         >
                           <button
                             className="w-full flex flex-col items-center gap-0.5 rounded-lg py-1 px-0.5 transition-all hover:opacity-80 active:scale-95"
                             style={hasDate
                               ? { backgroundColor: pColor?.bg }
                               : { backgroundColor: '#f1f5f9' }}
                             onClick={() => setSchedulePicker({
                               task, platform: p,
                               date: schedule?.date || '',
                               time: schedule?.time || ''
                             })}
                           >
                             <span className={cn("text-[10px] font-bold", hasDate ? "text-white" : "text-slate-500")}>
                               {hasDate ? format(parseISO(schedule!.date), 'dd/MM') : 'Ngày'}
                             </span>
                             {hasDate && (
                               <span className="text-[9px] font-semibold text-white/80">
                                 {schedule?.time || '- - : - -'}
                               </span>
                             )}
                           </button>
                         </td>
                       );
                     })}

                     {/* ======= NÚT VUÔNG: KÉO CẢ HÀNG (BOTH) ======= */}
                     <td 
                       className={cn("p-2 text-center text-slate-300 hover:text-blue-600 hover:bg-blue-50 cursor-grab active:cursor-grabbing align-middle transition-colors", getCellBorder('HANDLE', 'HANDLE'))}
                       onMouseEnter={() => dragTypeRef.current = 'BOTH'}
                       onDoubleClick={(e) => e.stopPropagation()}
                     >
                       <div className="w-8 h-8 rounded-lg border-2 border-slate-200 flex items-center justify-center mx-auto hover:border-blue-400 bg-white shadow-sm transition-all">
                         <GripVertical size={16} />
                       </div>
                     </td>
                   </tr>
                 );
               })}

               {/* NÚT THÊM (+) LUÔN NẰM Ở ĐÁY BẢNG */}
               <tr>
                 <td colSpan={16} className="p-2">
                   <div onClick={() => setShowAddModal(true)} className="w-full py-3 bg-slate-50/50 border-2 border-dashed border-slate-200 rounded-xl flex items-center justify-center hover:bg-blue-50 hover:border-blue-300 transition-colors cursor-pointer group shadow-sm">
                     <Plus size={20} className="text-slate-400 group-hover:text-blue-600 group-hover:scale-110 transition-transform" />
                   </div>
                 </td>
               </tr>
             </tbody>
           </table>
         </div>
            </div>
          )}

          {/* TAB 2: KẾ HOẠCH DỰ ÁN (VẼ LỊCH VÀ SIDEBAR) */}
        {activeTab === 'calendar' && (() => {
          // Thuật toán tính toán số ngày cần vẽ trên lưới lịch (Tuần hoặc Tháng)
          let calendarDays: Date[] = [];
          let currentTitle = "";

          if (smCalViewMode === 'week') {
             const startW = startOfWeek(smCalCenterDate, { weekStartsOn: 1 });
             const endW = endOfWeek(smCalCenterDate, { weekStartsOn: 1 });
             calendarDays = eachDayOfInterval({ start: startW, end: endW });
             currentTitle = `Tuần ${getWeek(smCalCenterDate)} (${format(startW, 'dd/MM')} - ${format(endW, 'dd/MM')})`;
          } else {
             const calMonthDate = selectedMonth ? parseISO(`${selectedMonth}-01`) : new Date();
             const calStart = startOfWeek(startOfMonth(calMonthDate), { weekStartsOn: 1 });
             const calEnd = endOfWeek(endOfMonth(calMonthDate), { weekStartsOn: 1 });
             calendarDays = eachDayOfInterval({ start: calStart, end: calEnd });
             currentTitle = `Tháng ${format(calMonthDate, 'MM/yyyy')}`;
          }

          return (
            <div className="flex-1 flex flex-col overflow-hidden bg-slate-50 rounded-b-2xl">
              
              {/* THANH CÔNG CỤ LỊCH (Chuyển Tuần/Tháng) */}
              <div className="flex items-center justify-between p-4 bg-white border-b border-slate-200 shrink-0 z-10">
                <div className="flex bg-blue-50 p-1 rounded-xl border border-blue-100">
                  <button onClick={() => setSmCalViewMode('week')} className={cn("px-5 py-2 rounded-lg text-sm font-bold transition-all", smCalViewMode === 'week' ? "bg-white text-blue-700 shadow-sm border border-slate-200" : "text-slate-500 hover:text-blue-600")}>Theo Tuần</button>
                  <button onClick={() => setSmCalViewMode('month')} className={cn("px-5 py-2 rounded-lg text-sm font-bold transition-all", smCalViewMode === 'month' ? "bg-white text-blue-700 shadow-sm border border-slate-200" : "text-slate-500 hover:text-blue-600")}>Theo Tháng</button>
                </div>
                
                <div className="flex items-center gap-4">
                  {smCalViewMode === 'week' && (
                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-1 shadow-inner">
                      <button onClick={() => setSmCalCenterDate(prev => subDays(prev, 7))} className="p-2 rounded-lg bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-600 transition-colors shadow-sm"><ChevronLeft size={18}/></button>
                      <span className="font-bold text-blue-800 min-w-[170px] text-center text-sm">{currentTitle}</span>
                      <button onClick={() => setSmCalCenterDate(prev => addDays(prev, 7))} className="p-2 rounded-lg bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-600 transition-colors shadow-sm"><ChevronRight size={18}/></button>
                    </div>
                  )}
                  {smCalViewMode === 'month' && (
                    <span className="font-bold text-slate-500 text-sm">{currentTitle} (Thay đổi ở thanh trên)</span>
                  )}
                </div>
              </div>

              <div className="flex-1 flex overflow-hidden">
                {/* KHUNG TRÁI: LƯỚI LỊCH */}
                <div className={cn("flex flex-col border-r border-slate-200 transition-all duration-300", selectedCalTask ? "w-2/3" : "w-full")}>
                  <div className="grid grid-cols-7 bg-white border-b border-slate-200 shrink-0 shadow-sm z-10">
                    {['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'].map(d => (
                      <div key={d} className="py-3 text-center font-bold text-slate-600 text-sm border-r border-slate-100 last:border-0">{d}</div>
                    ))}
                  </div>
                  
                  <div className="flex-1 overflow-y-auto bg-slate-100 p-px">
                    <div className={cn("grid grid-cols-7 gap-px bg-slate-200", smCalViewMode === 'week' ? "h-full grid-rows-1" : "h-full auto-rows-fr")}>
                      {calendarDays.map(day => {
                        const dateStr = format(day, 'yyyy-MM-dd');
                        const isCurrentMonth = smCalViewMode === 'week' ? true : isSameMonth(day, selectedMonth ? parseISO(`${selectedMonth}-01`) : new Date());
                        const isToday = isSameDay(day, new Date());
                        
                        const daySchedules: any[] = [];
                        smTasks.forEach((task: any) => {
                          const { smData } = getSMData(task);
                          if (!smData) return;
                          smData.schedules.forEach((schedule: any) => {
                            if (schedule.date === dateStr) {
                              daySchedules.push({ task, platform: schedule.platform, time: schedule.time });
                            }
                          });
                        });
                        
                        daySchedules.sort((a, b) => a.time.localeCompare(b.time));

                       return (
                          <div key={dateStr} className={cn("bg-white p-2 flex flex-col gap-1 transition-colors hover:bg-blue-50/30 min-h-0", !isCurrentMonth && "bg-slate-50 opacity-60", smCalViewMode === 'week' ? "min-h-[400px]" : "min-h-[100px]")}>
                            {/* Tiêu đề Ngày tháng (Cố định ở trên) */}
                            <div className="flex justify-between items-center mb-1 shrink-0 border-b border-slate-50 pb-1">
                              <span className="text-[10px] font-semibold text-slate-400">{format(day, 'dd/MM')}</span>
                              <span className={cn("text-sm font-bold w-6 h-6 flex items-center justify-center rounded-full", isToday ? "bg-blue-600 text-white shadow-md" : "text-slate-600")}>
                                {format(day, 'd')}
                              </span>
                            </div>
                            
                            {/* Khung chứa các Dự án (Chỉ cuộn nội bộ, KHÔNG làm giãn ô lịch) */}
                            <div className="flex-1 overflow-y-auto pr-1 space-y-1 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:bg-slate-200 min-h-0">
                              {daySchedules.map((sc, i) => {
                                const pColor = PLATFORM_COLORS[sc.platform] || { bg: '#94a3b8', light: '#f1f5f9' };
                                const isSelected = selectedCalTask?.task.id === sc.task.id && selectedCalTask?.platform === sc.platform;
                                
                                return (
                                  <div 
                                    key={i} 
                                    onClick={() => setSelectedCalTask(sc)}
                                    onDoubleClick={() => setActionTask(sc.task)}
                                    className={cn(
                                      "px-1.5 py-1.5 rounded-md text-white cursor-pointer transition-all flex items-center gap-1.5 shadow-sm", 
                                      isSelected ? "ring-2 ring-offset-1 ring-blue-500 scale-[1.02]" : "hover:scale-[1.02] hover:shadow-md"
                                    )} 
                                    style={{ backgroundColor: pColor.bg }}
                                    title={`${sc.time || '--:--'} - ${sc.task.project} (${sc.platform})`}
                                  >
                                    {/* 1. Giờ (Shrink-0 để luôn giữ nguyên kích thước không bị bóp méo) */}
                                    <span className="bg-white/20 px-1 py-0.5 rounded text-[10px] font-bold shrink-0 leading-none">
                                      {sc.time || '--:--'}
                                    </span>
                                    
                                    {/* 2. Tên dự án (Truncate tự động cắt thành "..." nếu tên quá dài) */}
                                    <span className="flex-1 truncate text-[10px] font-semibold">
                                      {sc.task.project}
                                    </span>
                                    
                                    {/* 3. Icon Logo nền tảng (Chữ cái đầu bọc trong hình tròn nền trắng) */}
                                    <div className="w-3.5 h-3.5 bg-white rounded-full flex items-center justify-center shrink-0 shadow-sm" title={sc.platform}>
                                      <span className="text-[8px] font-black leading-none" style={{ color: pColor.bg }}>
                                        {sc.platform.charAt(0)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* KHUNG PHẢI: SIDEBAR CHI TIẾT */}
                {selectedCalTask && (
                  <div className="w-1/3 bg-white flex flex-col shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.05)] z-10 animate-in slide-in-from-right-8 duration-300">
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
                      {/* Tiêu đề */}
                      <h3 className="font-bold text-blue-900 flex items-center gap-2 mr-auto shrink-0">
                        <FileText size={18}/> Chi tiết lịch đăng
                      </h3>

                      {/* Nút Chỉnh sửa */}
                      <button
                        onClick={() => { window.dispatchEvent(new CustomEvent('TRIGGER_EDIT', { detail: selectedCalTask.task })); }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-bold rounded-lg hover:bg-blue-700 transition-all shadow-sm shadow-blue-200 active:scale-95 shrink-0"
                        title="Chỉnh sửa toàn bộ dự án"
                      >
                        <Edit size={14} /> Chỉnh sửa
                      </button>

                      {/* Nút Xóa ngày */}
                      <button
                        onClick={() => {
                          const { note, smData } = getSMData(selectedCalTask.task);
                          if (!smData) return;
                          // Xóa đúng lịch của nền tảng đang được chọn
                          const newSchedules = smData.schedules.filter(
                            (s: any) => s.platform !== selectedCalTask.platform
                          );
                          const updatedTask = {
                            ...selectedCalTask.task,
                            note: encodeSMData(note, { ...smData, schedules: newSchedules }),
                          };
                          onUpdate(updatedTask);
                          setSelectedCalTask(null);
                          showToast(`Đã xóa lịch ${selectedCalTask.platform} khỏi dự án`, 'delete');
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-500 text-xs font-bold rounded-lg hover:bg-red-500 hover:text-white transition-all border border-red-200 active:scale-95 shrink-0"
                        title={`Xóa lịch đăng ${selectedCalTask.platform}`}
                      >
                        <Trash2 size={14} /> Xóa ngày
                      </button>

                      {/* Nút Đóng */}
                      <button onClick={() => setSelectedCalTask(null)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition-colors shrink-0">
                        <X size={18} />
                      </button>
                    </div>
                    
                    <div className="p-6 flex-1 overflow-y-auto space-y-6">
                      <div className="flex items-center gap-4">
                        <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow-md font-bold text-2xl" style={{ backgroundColor: PLATFORM_COLORS[selectedCalTask.platform]?.bg || '#94a3b8' }}>
                          {selectedCalTask.platform.charAt(0)}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-500 uppercase tracking-wider">{selectedCalTask.platform}</p>
                          <p className="text-2xl font-black text-slate-800">{selectedCalTask.time || 'Chưa hẹn giờ'}</p>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-400 uppercase">Tên Dự Án</label>
                        <p className="text-lg font-bold text-blue-900 mt-1 leading-snug">{selectedCalTask.task.project}</p>
                      </div>

                      <div className="flex gap-2">
                        <span className={cn("px-3 py-1.5 rounded-lg text-xs font-bold border", getStatusColor(selectedCalTask.task.status || 'NEW'))}>
                          {selectedCalTask.task.status === 'COMPLETED' ? 'Hoàn thành' : selectedCalTask.task.status === 'REVIEW' ? 'Chờ duyệt' : selectedCalTask.task.status === 'IN_PROGRESS' ? 'Đang làm' : selectedCalTask.task.status === 'INFO' ? 'Tìm thông tin' : 'Dự án mới'}
                        </span>
                        <span className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                          {getSMData(selectedCalTask.task).smData?.format || 'Hình ảnh'}
                        </span>
                      </div>

                      <div className="w-full h-px bg-slate-100 my-4"></div>

                      <div>
                        <label className="text-xs font-bold text-slate-400 uppercase flex items-center gap-1.5 mb-2"><MessageSquare size={14}/> Nội dung bài viết</label>
                        <div className="bg-slate-50 p-4 rounded-xl text-sm text-slate-700 whitespace-pre-wrap min-h-[100px]">
                          {selectedCalTask.task.description || <span className="italic text-slate-400">Không có nội dung mô tả.</span>}
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-400 uppercase flex items-center gap-1.5 mb-2"><Paperclip size={14}/> File / Hình ảnh</label>
                        {selectedCalTask.task.files?.length > 0 ? (
                           <div className="flex flex-col gap-2">
                             {selectedCalTask.task.files.map((fileData: string, fi: number) => {
                               const url = fileData.includes('|||') ? fileData.split('|||')[0] : fileData;
                               const name = fileData.includes('|||') ? fileData.split('|||')[1] : `File đính kèm ${fi + 1}`;
                               return (
                                 <a key={fi} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 p-3 bg-blue-50 text-blue-700 rounded-xl hover:bg-blue-100 transition-colors text-sm font-medium border border-blue-100 shadow-sm">
                                   <Paperclip size={16} className="shrink-0" /> <span className="truncate">{name}</span>
                                 </a>
                               );
                             })}
                           </div>
                        ) : <p className="text-sm text-slate-400 italic">Không có file đính kèm</p>}
                      </div>

                      {getSMData(selectedCalTask.task).note && (
                        <div>
                          <label className="text-xs font-bold text-slate-400 uppercase mb-2 block">Ghi chú nền tảng</label>
                          <p className="text-sm text-slate-600 italic bg-yellow-50 p-3 rounded-lg border border-yellow-100">{getSMData(selectedCalTask.task).note}</p>
                        </div>
                      )}
                    </div>
                    
                    </div>
                )}
              </div>
            </div>
          );
        })()}
        </div>

      {/* MODAL GIAO DỰ ÁN SOCIAL MEDIA MỚI */}
   {showAddModal && (
     <div className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-sm flex items-center justify-center animate-in fade-in p-4">
       <div className="bg-white w-full max-w-[1280px] min-h-[65vh] rounded-3xl shadow-2xl relative flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">

         {/* Header - giống edit form */}
         <div className="px-8 py-5 border-b border-slate-100 bg-slate-50 rounded-t-3xl flex items-center justify-between">
           <h3 className="text-2xl font-bold text-blue-900 flex items-center gap-3">
             <Plus size={28} className="text-blue-500"/> Giao Dự Án Social Media
           </h3>
          
         </div>

         <form onSubmit={(e) => {
           e.preventDefault();
           if (!formData.project) return;
           const deadlineDate = parseISO(formData.deadline);
           const currentWorkspace = localStorage.getItem('kpi_workspace') || 'public';
           if (currentWorkspace !== 'private' && isWeekend(deadlineDate)) {
             showToast('Không thể giao Deadline vào ngày nghỉ (Thứ 7, Chủ nhật)', 'error');
             return;
           }
           const smData: SMData = { format: formData.format as any, schedules: [] };

           // --- THUẬT TOÁN ĐỒNG BỘ THÁNG DỰ ÁN ---
           let customCreatedAt = new Date();
           if (selectedMonth) {
             const [y, m] = selectedMonth.split('-');
             customCreatedAt.setDate(1); // Tránh lỗi tràn ngày cuối tháng
             customCreatedAt.setFullYear(parseInt(y), parseInt(m) - 1);
           }

           onAdd({
             project: formData.project, description: formData.description,
             note: encodeSMData(formData.note, smData),
             files: formData.files,
             kpiLevel: formData.format === 'Video' ? 3 : 2,
             deadline: formData.deadline || format(new Date(), 'yyyy-MM-dd'),
             createdAt: customCreatedAt.toISOString() // Gắn gốc tháng vào dự án
           });
           
           setFormData({ project: '', description: '', format: 'Hình ảnh', note: '', deadline: '', files: [] });
           setShowAddModal(false);
           showToast('Đã tạo dự án Social Media', 'success');
         }} className="p-8 overflow-y-auto flex-1 space-y-7" id="sm-add-form">

           {/* HÀNG 1: Dự án (2/3) + Deadline (1/3) */}
           <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
             <div className="md:col-span-2 space-y-2">
               <label className="text-base font-semibold text-slate-600">Dự án</label>
               <input
                 required value={formData.project}
                 onChange={e => setFormData(prev => ({...prev, project: e.target.value}))}
                 placeholder="Tên dự án Social Media..."
                 className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none font-bold text-blue-900 transition-all"
               />
             </div>
             <div className="md:col-span-1 space-y-2">
               <label className="text-base font-semibold text-slate-600">Deadline</label>
               <input
                 type="date" required
                 value={formData.deadline}
                 onChange={e => {
                   const v = e.target.value;
                   const currentWorkspace = localStorage.getItem('kpi_workspace') || 'public';
                   if (v && currentWorkspace !== 'private' && isWeekend(parseISO(v))) {
                     showToast('Không thể giao Deadline vào ngày nghỉ (Thứ 7, Chủ nhật)', 'error');
                     return;
                   }
                   setFormData(prev => ({...prev, deadline: v}));
                 }}
                 className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none font-bold text-slate-700 transition-all"
               />
             </div>
           </div>

           {/* HÀNG 2: Mô tả (full width) */}
           <div className="space-y-2">
             <label className="text-base font-semibold text-slate-600">Mô tả và thông tin</label>
             <textarea
               value={formData.description}
               onChange={e => setFormData(prev => ({...prev, description: e.target.value}))}
               placeholder="Chi tiết nội dung dự án..."
               rows={5}
               className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700 transition-all"
             />
           </div>

           {/* HÀNG 3: Định dạng + Ghi chú (mỗi cái 1/3 + 2/3) */}
           <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
             <div className="md:col-span-1 space-y-2">
               <label className="text-base font-semibold text-slate-600">Định dạng</label>
               <select
                 value={formData.format}
                 onChange={e => setFormData(prev => ({...prev, format: e.target.value}))}
                 className={cn(
                   "w-full p-4 text-base rounded-xl border focus:ring-2 outline-none font-bold transition-all",
                   formData.format === 'Video'
                     ? "border-orange-200 bg-orange-50 text-orange-700 focus:ring-orange-400"
                     : "border-emerald-200 bg-emerald-50 text-emerald-700 focus:ring-emerald-400"
                 )}
               >
                 <option value="Hình ảnh">🖼 Hình ảnh</option>
                 <option value="Video">🎬 Video</option>
               </select>
             </div>
             <div className="md:col-span-2 space-y-2">
               <label className="text-base font-semibold text-slate-600">Ghi chú</label>
               <input
                 type="text" value={formData.note}
                 onChange={e => setFormData(prev => ({...prev, note: e.target.value}))}
                 placeholder="Ghi chú thêm..."
                 className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700 transition-all"
               />
             </div>
           </div>

           {/* HÀNG 4: File đính kèm (full width) */}
           <div className="space-y-2">
             <label className="text-base font-semibold text-slate-600">Hình ảnh và file đính kèm</label>
             <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 text-center hover:border-blue-400 transition-colors cursor-pointer relative">
               <input
                 type="file" multiple
                 onChange={e => e.target.files && processSMFiles(e.target.files)}
                 className="absolute inset-0 opacity-0 cursor-pointer"
               />
               <FileUp className="mx-auto text-slate-400 mb-2" size={32} />
               <p className="text-slate-500 text-sm">Kéo thả file vào bất cứ đâu trên màn hình hoặc click vào đây</p>

               {formData.files.length > 0 && (
                 <div className="mt-4 flex flex-wrap gap-2 justify-center">
                   {formData.files.map((fileData, i) => {
                     let displayName = "File đính kèm";
                     if (fileData.includes("|||")) displayName = fileData.split("|||")[1];
                     else if (fileData.includes("drive.google.com")) displayName = "Thư mục Drive đã lưu";
                     return (
                       <div key={i} className="group relative px-3 py-1.5 bg-blue-100 rounded-lg flex items-center text-blue-600 text-sm font-medium gap-2 shadow-sm hover:pr-8 transition-all">
                         <Paperclip size={14} className="shrink-0" />
                         <span className="truncate max-w-[250px]">{displayName}</span>
                         <button
                           type="button"
                           onClick={(e) => {
                             e.stopPropagation();
                             setFormData(prev => ({ ...prev, files: prev.files.filter((_, idx) => idx !== i) }));
                           }}
                           className="absolute right-2 opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 transition-opacity"
                         >
                           <Trash2 size={16} />
                         </button>
                       </div>
                     );
                   })}
                 </div>
               )}
             </div>
           </div>
         </form>

         {/* Footer - giống edit form */}
         <div className="px-8 py-5 border-t border-slate-100 bg-slate-50 rounded-b-3xl flex gap-4 mt-auto">
           <button
             type="button"
             onClick={() => { setFormData({ project: '', description: '', format: 'Hình ảnh', note: '', deadline: '', files: [] }); setShowAddModal(false); }}
             className="flex-1 bg-white border border-slate-300 text-slate-700 p-4 text-base rounded-xl font-bold hover:bg-slate-100 active:scale-95 transition-all"
           >
             Hủy
           </button>
           <button
             type="submit"
             form="sm-add-form"
             onClick={() => {
               // trigger submit via hidden form id workaround
               const form = document.querySelector('#sm-add-form') as HTMLFormElement;
               form?.requestSubmit();
             }}
             className="flex-[2] bg-blue-600 text-white p-4 text-base rounded-xl font-bold shadow-lg hover:bg-blue-700 active:scale-95 transition-all"
           >
             Lưu Dự Án
           </button>
         </div>
       </div>
     </div>
   )}
      {/* MODAL HÀNH ĐỘNG (KHI NHÁY ĐÚP CHUỘT) */}
   {actionTask && (
     <div className="fixed inset-0 z-[130] bg-black/40 backdrop-blur-sm flex items-center justify-center animate-in fade-in">
       <div className="bg-white p-8 rounded-3xl max-w-sm w-full text-center space-y-4 shadow-2xl relative">
         <h3 className="text-xl font-bold text-slate-800">Tùy chọn Dự án</h3>
         <div className="flex flex-col gap-3">
           <button onClick={() => { setViewTask(actionTask); setActionTask(null); }}
                   className="w-full bg-emerald-500 text-white py-3 rounded-xl font-bold flex justify-center items-center gap-2 hover:bg-emerald-600 transition-colors shadow-md shadow-emerald-200">
             <FileText size={18}/> Xem dự án
           </button>
           <button onClick={() => { window.dispatchEvent(new CustomEvent('TRIGGER_EDIT', { detail: actionTask })); setActionTask(null); }}
                   className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold flex justify-center items-center gap-2 hover:bg-blue-700 transition-colors shadow-md shadow-blue-200">
             <Edit size={18}/> Chỉnh sửa
           </button>
           <button onClick={() => { onDelete(actionTask.id); setActionTask(null); showToast('Đã xóa dự án', 'delete'); }}
                   className="w-full bg-red-500 text-white py-3 rounded-xl font-bold flex justify-center items-center gap-2 hover:bg-red-600 transition-colors shadow-md shadow-red-200">
             <Trash2 size={18}/> Xóa dự án
           </button>
           <button onClick={() => setActionTask(null)}
                   className="w-full bg-white border border-slate-200 text-slate-500 py-3 rounded-xl font-bold hover:bg-slate-50 mt-2 transition-colors">
             Hủy
           </button>
         </div>
       </div>
     </div>
   )}

      {/* MODAL CHỌN NGÀY GIỜ */}
   {schedulePicker && (
     <SchedulePickerModal
       platform={schedulePicker.platform}
       initialDate={schedulePicker.date}
       initialTime={schedulePicker.time}
       pColor={PLATFORM_COLORS[schedulePicker.platform] || { bg: '#64748b', light: '#f1f5f9' }}
       onSave={(date, time) => {
         const { note, smData } = getSMData(schedulePicker.task);
         const currentData = smData || { format: 'Hình ảnh', schedules: [] };
         
         // 1. Cập nhật nền tảng người dùng vừa bấm chọn
         let idx = currentData.schedules.findIndex((s: any) => s.platform === schedulePicker.platform);
         if (idx === -1) {
           currentData.schedules.push({ platform: schedulePicker.platform as SMPlatform, date: '', time: '' });
           idx = currentData.schedules.length - 1;
         }
         currentData.schedules[idx].date = date;
         currentData.schedules[idx].time = time;

         // 2. THUẬT TOÁN AUTO-SCHEDULE (Cộng trừ ngày các nền tảng phụ)
         if (autoSchedule.enabled && schedulePicker.platform === autoSchedule.mainPlatform) {
           autoSchedule.subPlatforms.forEach(sub => {
             let subIdx = currentData.schedules.findIndex((s: any) => s.platform === sub.platform);
             if (subIdx === -1) {
               currentData.schedules.push({ platform: sub.platform as SMPlatform, date: '', time: time });
               subIdx = currentData.schedules.length - 1;
             }
             try {
               // Tự động tính toán ngày dựa trên mốc chính
               const calculatedDate = addDays(parseISO(date), sub.offsetDays);
               currentData.schedules[subIdx].date = format(calculatedDate, 'yyyy-MM-dd');
               // Gán luôn giờ của mốc chính cho mốc phụ (nếu mốc phụ chưa có giờ)
               if (!currentData.schedules[subIdx].time) {
                 currentData.schedules[subIdx].time = time;
               }
             } catch (e) { console.error("Lỗi xếp lịch tự động:", e); }
           });
         }

         onUpdate({ ...schedulePicker.task, note: encodeSMData(note, currentData) });
         setSchedulePicker(null);
       }}
       onClear={() => {
         const { note, smData } = getSMData(schedulePicker.task);
         const currentData = smData || { format: 'Hình ảnh', schedules: [] };
         const idx = currentData.schedules.findIndex((s: any) => s.platform === schedulePicker.platform);
         if (idx !== -1) {
           currentData.schedules[idx].date = '';
           currentData.schedules[idx].time = '';
         }
         onUpdate({ ...schedulePicker.task, note: encodeSMData(note, currentData) });
         setSchedulePicker(null);
       }}
       onCancel={() => setSchedulePicker(null)}
     />
   )}

      {/* BẢNG XEM CHI TIẾT DỰ ÁN SOCIAL MEDIA */}
   {viewTask && (
     <GlobalViewModal
       task={viewTask}
       onClose={() => setViewTask(null)}
       onDelete={(id) => { onDelete(id); setViewTask(null); }}
     />
   )}
      {/* 3. MODAL CÀI ĐẶT (BÁNH RĂNG) */}
      {showSettings && (
        <div className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-sm flex items-center justify-center animate-in fade-in">
          <div className="bg-white p-8 rounded-3xl w-full max-w-xl shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <h3 className="text-2xl font-bold text-blue-900 mb-6 flex items-center gap-2 border-b border-slate-100 pb-4"><Settings size={24}/> Cài Đặt Social Media</h3>
            
            <div className="space-y-8">
              {/* Chức năng 1: Ẩn hiện cột */}
              <div className="space-y-4">
                <h4 className="font-bold text-slate-800 text-lg bg-slate-50 p-3 rounded-lg border border-slate-100">1. Tùy chỉnh Hiển thị Cột</h4>
                <div className="grid grid-cols-2 gap-3 px-2">
                  {Object.keys(visibleCols).map(col => (
                    <label key={col} className="flex items-center gap-3 cursor-pointer group">
                      <input type="checkbox" checked={visibleCols[col]} onChange={() => setVisibleCols(prev => ({...prev, [col]: !prev[col]}))} className="w-5 h-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                      <span className="font-bold text-slate-600 group-hover:text-blue-600 transition-colors">{col}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Chức năng 2: Xếp lịch tự động */}
              <div className="space-y-4">
                 <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100">
                    <h4 className="font-bold text-slate-800 text-lg">2. Tự động xếp ngày (Cross-posting)</h4>
                    <label className="relative inline-flex items-center cursor-pointer ml-auto">
                      <input type="checkbox" checked={autoSchedule.enabled} onChange={() => setAutoSchedule(prev => ({...prev, enabled: !prev.enabled}))} className="sr-only peer" />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                 </div>
                 
                 {autoSchedule.enabled ? (
                    <div className="p-4 border border-blue-100 rounded-xl bg-blue-50/30 space-y-4">
                      <div>
                        <label className="text-sm font-bold text-slate-600 block mb-2">Nền tảng CHÍNH (Gốc - 0 ngày)</label>
                        <select value={autoSchedule.mainPlatform} onChange={e => setAutoSchedule(prev => ({...prev, mainPlatform: e.target.value, subPlatforms: []}))} className="w-full p-3 rounded-xl border border-slate-200 font-bold text-blue-800">
                          {platforms.map(p => <option key={p} value={p}>{p}</option>)}
                        </select>
                      </div>
                      {/* KHUNG CÀI ĐẶT NỀN TẢNG PHỤ (VÔ HẠN NGÀY) */}
                      <div className="mt-4 space-y-3">
                        <label className="text-sm font-bold text-slate-600 block border-b border-blue-100 pb-2">Nền tảng Tự động Ăn theo (Chọn ngày hiển thị sau)</label>
                        {platforms.filter(p => p !== autoSchedule.mainPlatform).map(p => {
                          const subConfig = autoSchedule.subPlatforms.find(sub => sub.platform === p);
                          const isChecked = !!subConfig;
                          return (
                            <div key={p} className="flex items-center justify-between bg-white p-3 rounded-xl border border-slate-200 shadow-sm transition-all hover:border-blue-300">
                              <label className="flex items-center gap-3 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setAutoSchedule(prev => ({ ...prev, subPlatforms: [...prev.subPlatforms, { platform: p, offsetDays: 1 }] }));
                                    } else {
                                      setAutoSchedule(prev => ({ ...prev, subPlatforms: prev.subPlatforms.filter(sub => sub.platform !== p) }));
                                    }
                                  }}
                                  className="w-5 h-5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                                />
                                <span className="font-bold text-slate-700">{p}</span>
                              </label>
                              
                              {isChecked && (
                                <div className="flex items-center gap-2 animate-in fade-in zoom-in-95">
                                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Cách mốc chính:</span>
                                  <input
                                    type="number"
                                    value={subConfig.offsetDays}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value) || 0;
                                      setAutoSchedule(prev => ({
                                        ...prev,
                                        subPlatforms: prev.subPlatforms.map(sub => sub.platform === p ? { ...sub, offsetDays: val } : sub)
                                      }));
                                    }}
                                    className="w-16 p-1.5 text-center border-2 border-blue-100 rounded-lg text-sm font-black text-blue-700 focus:border-blue-500 focus:ring-0 outline-none transition-colors"
                                  />
                                  <span className="text-xs font-semibold text-slate-500">ngày</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                 ) : (
                    <p className="text-sm text-slate-400 italic px-2">Bật công tắc để kích hoạt tính năng tự động cộng ngày.</p>
                 )}
              </div>
            </div>

            <div className="flex gap-4 pt-6 mt-8 border-t border-slate-100">
              <button onClick={() => setShowSettings(false)} className="px-6 py-3 rounded-xl bg-slate-100 font-bold text-slate-600 hover:bg-slate-200 transition-colors">Hủy</button>
              <button onClick={() => { setShowSettings(false); showToast('Đã lưu cài đặt Social Media', 'success'); }} className="flex-1 bg-blue-600 text-white font-bold py-3 rounded-xl shadow-lg shadow-blue-200 hover:bg-blue-700 active:scale-95 transition-all">Lưu thay đổi</button>
            </div>
          </div>
        </div>
      )}

      {/* 4. MODAL CHỌN CỘT VÀ TẢI XUỐNG EXCEL */}
      {showExportModal && (
        <div className="fixed inset-0 z-[140] bg-black/50 backdrop-blur-sm flex items-center justify-center animate-in fade-in p-4">
          <div className="bg-white p-8 rounded-3xl w-full max-w-lg shadow-2xl relative">
            <h3 className="text-2xl font-bold text-emerald-700 mb-6 flex items-center gap-3 border-b border-slate-100 pb-4">
              <Download size={24} /> Xuất File Excel
            </h3>
            
            <div className="space-y-4 mb-8">
              <p className="text-sm font-semibold text-slate-600">Chọn các cột dữ liệu bạn muốn tải về:</p>
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-100">
                {['Tiến độ', 'Nội dung', 'Ghi chú', ...platforms].map(col => (
                  <label key={col} className="flex items-center gap-3 cursor-pointer group">
                    <input 
                      type="checkbox" 
                      checked={!!exportCols[col as keyof typeof exportCols]} 
                      onChange={() => setExportCols((prev: any) => ({...prev, [col]: !prev[col]}))} 
                      className="w-5 h-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" 
                    />
                    <span className="font-bold text-slate-700 group-hover:text-emerald-600 transition-colors">{col}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-400 italic">* Các cột cơ bản như STT, Tên Dự án, Định dạng sẽ tự động được xuất.</p>
            </div>

            <div className="flex gap-4">
              <button onClick={() => setShowExportModal(false)} className="flex-1 px-6 py-3 rounded-xl bg-slate-100 font-bold text-slate-600 hover:bg-slate-200 transition-colors active:scale-95">
                Hủy
              </button>
              <button 
                onClick={() => {
                  // THUẬT TOÁN TẠO FILE EXCEL TỪ HTML GẮN KÈM CSS TẠO MÀU BẢNG
                  let html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
                    <head><meta charset="utf-8">
                    <style>
                      table { border-collapse: collapse; font-family: Arial, sans-serif; width: 100%; }
                      
                      /* CHỐT CHIỀU CAO TIÊU ĐỀ: 30px */
                      th { background-color: #1e3a8a; color: #ffffff; font-weight: bold; border: 1px solid #94a3b8; padding: 10px; text-align: center; vertical-align: middle; height: 30px; }
                      td { border: 1px solid #cbd5e1; padding: 8px; vertical-align: middle; }
                      
                      .wrap-text { white-space: normal; mso-word-wrap: break-word; }
                      
                      .bg-fb { background-color: #1877F2; color: #ffffff; font-weight: bold; text-align: center; }
                      .bg-zl { background-color: #0068FF; color: #ffffff; font-weight: bold; text-align: center; }
                      .bg-oazl { background-color: #006AF5; color: #ffffff; font-weight: bold; text-align: center; }
                      .bg-tt { background-color: #010101; color: #ffffff; font-weight: bold; text-align: center; }
                      .bg-sp { background-color: #EE4D2D; color: #ffffff; font-weight: bold; text-align: center; }
                      .bg-status { font-weight: bold; text-align: center; color: #334155; }
                    </style>
                    </head><body>
                      <h2 style="color: #1e3a8a; text-align: center; text-transform: uppercase;">BÁO CÁO SOCIAL MEDIA - ${selectedMonth ? 'THÁNG ' + selectedMonth : 'TẤT CẢ'}</h2>
                      <table>
                        <thead>
                          <tr>
                            <th style="width: 50px;">STT</th>
                            <th style="width: 250px;">Dự án</th>
                            ${exportCols['Tiến độ'] ? '<th style="width: 120px;">Tiến độ</th>' : ''}
                            ${exportCols['Nội dung'] ? '<th style="width: 400px;">Nội dung</th>' : ''}
                            ${exportCols['Ghi chú'] ? '<th style="width: 250px;">Ghi chú</th>' : ''}
                            <th style="width: 100px;">Định dạng</th>
                            ${platforms.map(p => exportCols[p] ? `<th style="width: 110px;">${p}</th>` : '').join('')}
                          </tr>
                        </thead>
                        <tbody>
                  `;

                  // ĐỔ DỮ LIỆU
                  smTasks.forEach((task: any, index: number) => {
                    const { note, smData } = getSMData(task);
                    const statusText = task.status === 'COMPLETED' ? 'Hoàn thành' : task.status === 'REVIEW' ? 'Chờ duyệt' : task.status === 'IN_PROGRESS' ? 'Đang làm' : task.status === 'INFO' ? 'Tìm thông tin' : 'Dự án mới';
                    const formatData = smData?.format || 'Hình ảnh';

                    const excelLineBreak = '<br style="mso-data-placement:same-cell;"/>';
                    const safeDesc = task.description ? task.description.replace(/\n/g, excelLineBreak) : '';
                    const safeNote = note ? note.replace(/\n/g, excelLineBreak) : '';

                    const rowBgColor = index % 2 === 0 ? '#ffffff' : '#f0f7ff';

                    // CHỐT CHIỀU CAO HÀNG DỰ ÁN: 60px (Gấp đôi chiều cao tiêu đề 30px)
                    html += `<tr style="background-color: ${rowBgColor}; height: 60px;">
                      <td style="text-align: center;">${index + 1}</td>
                      <td><strong>${task.project}</strong></td>
                      ${exportCols['Tiến độ'] ? `<td class="bg-status">${statusText}</td>` : ''}
                      ${exportCols['Nội dung'] ? `<td class="wrap-text">${safeDesc}</td>` : ''}
                      ${exportCols['Ghi chú'] ? `<td class="wrap-text">${safeNote}</td>` : ''}
                      <td style="text-align: center;">${formatData}</td>
                    `;

                    platforms.forEach(p => {
                      if (!exportCols[p]) return;
                      const schedule = smData?.schedules.find((s: any) => s.platform === p);
                      if (schedule?.date) {
                         const bgClass = p === 'Facebook' ? 'bg-fb' : p === 'Zalo' ? 'bg-zl' : p === 'OA Zalo' ? 'bg-oazl' : p === 'Tiktok' ? 'bg-tt' : 'bg-sp';
                         const formattedDate = format(parseISO(schedule.date), 'dd/MM');
const formattedTime = schedule.time || '--:--';
html += `<td class="${bgClass}">${formattedDate} | ${formattedTime}</td>`;
                      } else {
                         html += `<td style="text-align: center; color: #94a3b8;">-</td>`;
                      }
                    });

                    html += `</tr>`;
                  });

                  html += `</tbody></table></body></html>`;

                  const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = `Bao_Cao_Social_Media_${selectedMonth || 'TatCa'}.xls`;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                  URL.revokeObjectURL(url);
                  
                  setShowExportModal(false);
                  showToast('Đã xuất file Excel thành công!', 'success');
                }} 
                className="flex-[2] bg-emerald-600 text-white font-bold py-3 rounded-xl shadow-lg shadow-emerald-200 hover:bg-emerald-700 active:scale-95 transition-all flex items-center justify-center gap-2"
              >
                <Download size={20} /> Tải File Ngay
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
// --- Section: Giao Việc ---
function GiaoViec({ tasks, onAdd, onDelete, onUpdate, showToast, onDoubleClickTask }: { 
  tasks: Task[], 
  onAdd: (task: any) => void, 
  onDelete: (id: string) => void,
  onUpdate: (task: Task) => void,
  showToast: (message: string, type: 'success' | 'delete' | 'edit' | 'error' | 'cancel', task?: Task) => void,
  onDoubleClickTask?: (task: Task) => void
}) {
  const [formData, setFormData] = useState({
    project: '',
    description: '',
    deadline: format(new Date(), 'yyyy-MM-dd'),
    kpiLevel: KPILevel.LEVEL_1,
    note: '',
    files: [] as string[]
  });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.project) return;
    
    // Kiểm tra chặn giao việc ngày nghỉ (Thứ 7, Chủ Nhật) (Bỏ qua nếu là tài khoản Private)
    const deadlineDate = parseISO(formData.deadline);
    const currentWorkspace = localStorage.getItem('kpi_workspace') || 'public';
    if (currentWorkspace !== 'private' && isWeekend(deadlineDate)) {
      showToast('Không thể giao Deadline vào ngày nghỉ (Thứ 7, Chủ nhật)', 'error');
      return;
    }

    onAdd(formData);
    setFormData({ project: '', description: '', deadline: format(new Date(), 'yyyy-MM-dd'), kpiLevel: KPILevel.LEVEL_1, note: '', files: [] });
  };

  const processFiles = (files: FileList) => {
    if (!files) return;
    Array.from(files).forEach((file: File) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const fileString = (reader.result as string) + "|||" + file.name;
        setFormData(prev => ({ ...prev, files: [...prev.files, fileString] }));
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => { if (e.target.files) processFiles(e.target.files); };
 // Bắt sự kiện thả file từ hệ thống toàn màn hình
  useEffect(() => {
    const handleGlobalDrop = (e: any) => {
      // Bỏ qua không nhận file nếu Bảng Chỉnh Sửa đang bật (để tránh 1 file bị add nhầm vào cả 2 nơi)
      if (!document.getElementById('global-edit-form')) {
        processFiles(e.detail);
      }
    };
    window.addEventListener('GLOBAL_FILE_DROP', handleGlobalDrop);
    return () => window.removeEventListener('GLOBAL_FILE_DROP', handleGlobalDrop);
  }, []);
// --- BẮT ĐẦU: LOGIC LỌC THÁNG, SẮP XẾP & PHÂN TRANG ---
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  
  // Tham chiếu thanh cuộn ngang
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollLeft = () => {
    if (scrollContainerRef.current) scrollContainerRef.current.scrollBy({ left: -200, behavior: 'smooth' });
  };
  const scrollRight = () => {
    if (scrollContainerRef.current) scrollContainerRef.current.scrollBy({ left: 200, behavior: 'smooth' });
  };

  // 1. Nhóm và đếm dự án theo tháng (Dựa trên THÁNG DEADLINE)
  const monthGroups = useMemo(() => {
    const groups: { [key: string]: number } = {};
    tasks.forEach(task => {
      const date = parseISO(task.deadline);
      const monthKey = format(date, 'MM/yyyy');
      groups[monthKey] = (groups[monthKey] || 0) + 1;
    });
    return Object.entries(groups).sort((a, b) => {
      const [m1, y1] = a[0].split('/');
      const [m2, y2] = b[0].split('/');
      if (y1 !== y2) return parseInt(y1) - parseInt(y2);
      return parseInt(m1) - parseInt(m2);
    });
  }, [tasks]);

  // 2. Lọc và sắp xếp dữ liệu (Khóa chặt theo Deadline)
  const processedTasks = useMemo(() => {
    let filtered = [...tasks];
    
    if (selectedMonth) {
      // NẾU CHỌN THÁNG: Lấy dự án có DEADLINE trong tháng đó
      filtered = filtered.filter(task => {
        const date = parseISO(task.deadline);
        return format(date, 'MM/yyyy') === selectedMonth;
      });
      filtered.sort((a, b) => startOfDay(parseISO(a.deadline)).getTime() - startOfDay(parseISO(b.deadline)).getTime());
    } else {
      // MẶC ĐỊNH (Tất cả): Sắp xếp theo Deadline mới nhất lên đầu
      filtered.sort((a, b) => {
         const dateA = new Date(a.deadline || 0).getTime();
         const dateB = new Date(b.deadline || 0).getTime();
         return dateB - dateA;
      });
    }
    return filtered;
  }, [tasks, selectedMonth]);

  // 3. Cắt dữ liệu cho trang hiện tại
  const totalPages = Math.max(1, Math.ceil(processedTasks.length / itemsPerPage));
  const paginatedTasks = processedTasks.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // Tự động quay về trang 1 nếu đổi tháng hoặc số lượng task thay đổi
  useEffect(() => { setCurrentPage(1); }, [selectedMonth, tasks.length]);
  // --- KẾT THÚC LOGIC ---
  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 relative">
      <h2 className="text-3xl font-bold text-center text-blue-900 mb-12">Giao Việc Mới</h2>
      
      {/* 1. KHUNG FORM THÊM MỚI (Giữ nguyên) */}
      <form onSubmit={handleAddSubmit} className="bg-white p-6 md:p-8 rounded-3xl shadow-xl border border-blue-100 space-y-6">
        <h3 className="text-xl font-bold text-blue-900 mb-2 border-b border-blue-100 pb-4">Thêm Dự Án Mới</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="text-base font-semibold text-slate-600">Dự án</label>
            <input type="text" required value={formData.project} onChange={e => setFormData(prev => ({ ...prev, project: e.target.value }))} placeholder="Tên dự án..." className="w-full p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-base" />
          </div>
          <div className="space-y-2">
            <label className="text-base font-semibold text-slate-600">Deadline</label>
            <input type="date" required min={format(new Date(), 'yyyy-MM-dd')} value={formData.deadline} onChange={e => setFormData(prev => ({ ...prev, deadline: e.target.value }))} className="w-full p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-base" />
          </div>
          <div className="space-y-2 md:col-span-2">
            <label className="text-base font-semibold text-slate-600">Mô tả và thông tin</label>
            <textarea value={formData.description} onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))} placeholder="Chi tiết công việc..." rows={4} className="w-full p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-base" />
          </div>
          <div className="space-y-2">
            <label className="text-base font-semibold text-slate-600">Đánh giá KPI</label>
            <select value={formData.kpiLevel} onChange={e => setFormData(prev => ({ ...prev, kpiLevel: parseInt(e.target.value) }))} className="w-full p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-base">
              {(Object.entries(KPI_CONFIG) as [string, {label:string; displayHours:string; points:number; color:string}][]).map(([level, config]) => (
                <option key={level} value={level}>{config.label} ({config.displayHours} - {config.points}đ)</option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <label className="text-base font-semibold text-slate-600">Ghi chú</label>
            <input type="text" value={formData.note} onChange={e => setFormData(prev => ({ ...prev, note: e.target.value }))} placeholder="Ghi chú thêm..." className="w-full p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-base" />
          </div>
          <div className="md:col-span-2 space-y-2">
            <label className="text-base font-semibold text-slate-600">Hình ảnh và file đính kèm</label>
            <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 text-center hover:border-blue-400 transition-colors cursor-pointer relative">
              <input type="file" multiple onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
              <FileUp className="mx-auto text-slate-400 mb-2" size={32} />
              <p className="text-slate-500 text-sm">Kéo thả file vào bất cứ đâu trên màn hình hoặc click vào đây</p>
              {formData.files.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 justify-center">
                  {formData.files.map((fileData, i) => {
                    let displayName = "File đính kèm";
                    if (fileData.includes("|||")) displayName = fileData.split("|||")[1];
                    else if (fileData.includes("drive.google.com")) displayName = "Thư mục Drive đã lưu";
                    return (
                      <div key={i} className="group relative px-3 py-1.5 bg-blue-100 rounded-lg flex items-center text-blue-600 text-sm font-medium gap-2 shadow-sm hover:pr-8 transition-all">
                        <Paperclip size={14} className="shrink-0" />
                        <span className="truncate max-w-[250px]">{displayName}</span>
                        <button type="button" onClick={() => setFormData(prev => ({ ...prev, files: prev.files.filter((_, idx) => idx !== i) }))} className="absolute right-2 opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 transition-opacity">
                          <Trash2 size={16} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
        <button type="submit" className="w-full bg-blue-600 text-white p-4 rounded-xl font-bold hover:bg-blue-700 shadow-lg shadow-blue-200 transition-all active:scale-[0.98]">
          Giao Việc Ngay
        </button>
      </form>

     {/* 2. BẢNG DANH SÁCH VÀ BỘ LỌC */}
      <div className="flex flex-col gap-4">
        
        {/* THANH BỘ LỌC THÁNG NGANG */}
        <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-2xl border border-slate-100">
          <button onClick={() => setSelectedMonth(null)} className={cn("shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all font-bold text-sm", selectedMonth === null ? "bg-blue-600 text-white shadow-md" : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200")}>
            <span>Tất cả Dự án</span>
            <span className={cn("px-2 py-0.5 rounded-lg text-[10px]", selectedMonth === null ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-500")}>{tasks.length}</span>
          </button>
          
          <div className="w-px h-8 bg-slate-200 mx-1"></div>
          
          <button onClick={scrollLeft} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 shadow-sm shrink-0 active:scale-95 transition-all">
            <ChevronLeft size={18} />
          </button>
          
          <div ref={scrollContainerRef} className="flex-1 flex items-center gap-2 overflow-x-auto scroll-smooth px-1 [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: 'none' }}>
            {monthGroups.map(([month, count]) => (
              <button key={month} onClick={() => setSelectedMonth(month)} className={cn("shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all font-bold text-sm", selectedMonth === month ? "bg-blue-600 text-white shadow-md" : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200")}>
                <span>Tháng {month}</span>
                <span className={cn("px-2 py-0.5 rounded-lg text-[10px]", selectedMonth === month ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-500")}>{count}</span>
              </button>
            ))}
          </div>

          <button onClick={scrollRight} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 shadow-sm shrink-0 active:scale-95 transition-all">
            <ChevronRight size={18} />
          </button>
        </div>

        {/* BẢNG DỮ LIỆU CÓ ĐỘ CAO TỐI THIỂU ĐỂ TRÁNH GIẬT TRANG LÊN XUỐNG */}
        <div className="bg-white rounded-3xl shadow-xl border border-blue-100 flex flex-col min-h-[850px]">
          <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-blue-600 text-white">
                <th className="p-4 font-semibold text-base w-16">Sửa</th>
                <th className="p-4 font-semibold text-base w-16">STT</th>
                <th className="p-4 font-semibold text-base min-w-[150px]">Dự án</th>
                <th className="p-4 font-semibold text-base max-w-[400px]">Mô tả</th>
                <th className="p-4 font-semibold text-base w-24">File</th>
                <th className="p-4 font-semibold text-base w-32 whitespace-nowrap">Deadline</th>
                <th className="p-4 font-semibold text-base w-24 whitespace-nowrap">KPI</th>
                <th className="p-4 font-semibold text-base max-w-[200px]">Ghi chú</th>
                <th className="p-4 font-semibold text-base w-16">Xóa</th>
              </tr>
            </thead>
            <tbody>
              {paginatedTasks.map((task, index) => {
                const isPastDeadline = isBefore(parseISO(task.deadline), startOfDay(new Date()));
                const isCompleted = task.status === TaskStatus.COMPLETED;
                return (
                  <tr 
                    key={task.id} 
                    onDoubleClick={() => onDoubleClickTask && onDoubleClickTask(task)}
                    title="Nháy đúp chuột để Sửa hoặc Xóa"
                    className={cn(
                      "transition-colors",
                      isCompleted ? "bg-slate-100 text-slate-400" : (
                        isPastDeadline 
                          ? (index % 2 === 0 ? "bg-slate-100 text-slate-500" : "bg-slate-50 text-slate-500")
                          : (index % 2 === 0 ? "bg-blue-50/50" : "bg-white")
                      )
                    )}>
                    <td className="p-4 text-sm align-top">
                      {/* NÚT CHỈNH SỬA GỌI BẢNG TOÀN CẦU */}
                      <button 
                        onClick={() => window.dispatchEvent(new CustomEvent('TRIGGER_EDIT', { detail: task }))} 
                        className="text-blue-400 hover:text-blue-600 transition-colors"
                      >
                        <Edit size={18} />
                      </button>
                    </td>
                    <td className="p-4 text-sm font-medium">{(currentPage - 1) * itemsPerPage + index + 1}</td>
                    <td className="p-4 text-sm align-top"><ExpandableText text={task.project} isProject /></td>
                    <td className="p-4 text-sm align-top max-w-[300px]"><ExpandableText text={task.description} /></td>
                    <td className="p-4 text-sm align-top"><ExpandableFiles files={task.files} /></td>
                    <td className="p-4 text-sm font-medium align-top whitespace-nowrap">{format(parseISO(task.deadline), 'dd/MM/yyyy')}</td>
                    <td className="p-4 text-sm align-top whitespace-nowrap">
                      <span className={cn("px-3 py-1 rounded-full text-white text-xs font-bold", (isPastDeadline || isCompleted) && "opacity-60")} style={{ backgroundColor: isCompleted ? '#94a3b8' : KPI_CONFIG[task.kpiLevel].color }}>
                        {KPI_CONFIG[task.kpiLevel].label}
                      </span>
                    </td>
                    <td className="p-4 text-sm align-top max-w-[200px]"><ExpandableText text={getSMData(task).note || ''} /></td>
                    <td className="p-4 text-sm align-top">
                      <button onClick={() => onDelete(task.id)} className="text-red-400 hover:text-red-600 transition-colors">
                        <Trash2 size={18} />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {paginatedTasks.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-12 text-center text-slate-400 italic">Chưa có công việc nào được giao</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        
        {/* THANH ĐIỀU HƯỚNG PHÂN TRANG (PAGINATION) */}
        {totalPages > 0 && (
          <div className="flex items-center justify-center gap-2 p-4 border-t border-slate-100 bg-slate-50/50 mt-auto rounded-b-3xl">
            <button onClick={() => setCurrentPage(1)} disabled={currentPage === 1} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 disabled:opacity-40 transition-all font-bold flex items-center shadow-sm active:scale-95" title="Trang đầu tiên">
              <ChevronLeft size={16} className="-mr-1"/><ChevronLeft size={16} />
            </button>
            <button onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))} disabled={currentPage === 1} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 disabled:opacity-40 transition-all shadow-sm active:scale-95" title="Trang trước">
              <ChevronLeft size={16}/>
            </button>
            
            <span className="px-6 py-2 text-sm font-bold text-blue-700 bg-blue-50 rounded-lg border border-blue-100 shadow-inner min-w-[120px] text-center">
              Trang {currentPage} / {totalPages}
            </span>
            
            <button onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))} disabled={currentPage === totalPages} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 disabled:opacity-40 transition-all shadow-sm active:scale-95" title="Trang sau">
              <ChevronRight size={16}/>
            </button>
            <button onClick={() => setCurrentPage(totalPages)} disabled={currentPage === totalPages} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 disabled:opacity-40 transition-all font-bold flex items-center shadow-sm active:scale-95" title="Trang cuối cùng">
              <ChevronRight size={16} className="-mr-1"/><ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}

// --- Section: Công Việc Hàng Ngày ---
function CongViecHangNgay({ tasks, onUpdate, onDoubleClickTask }: { tasks: Task[], onUpdate: (task: Task) => void, onDoubleClickTask?: (task: Task) => void }) {
  const [selectedDate, setSelectedDate] = useState(startOfDay(new Date()));
  const today = startOfDay(new Date());
  
  // Calculate valid dates (3 days ago to future days with tasks)
  const validDates = useMemo(() => {
    const dates = new Set<number>();
    
    // Add 3 days ago up to today
    for (let i = 3; i >= 0; i--) {
      dates.add(subDays(today, i).getTime());
    }
    
    // Add future days that have tasks
    tasks.forEach(task => {
      task.workingDays.forEach((day: any) => {
        const date = startOfDay(parseISO(day)).getTime();
        if (date > today.getTime()) {
          dates.add(date);
        }
      });
    });
    
    return Array.from(dates).sort((a, b) => a - b).map(t => new Date(t));
  }, [tasks, today]);

  const currentIndex = validDates.findIndex(d => isSameDay(d, selectedDate));
  
  const handlePrevDay = () => {
    if (currentIndex > 0) {
      setSelectedDate(validDates[currentIndex - 1]);
    }
  };

  const handleNextDay = () => {
    if (currentIndex < validDates.length - 1) {
      setSelectedDate(validDates[currentIndex + 1]);
    }
  };
  
  const currentTasks = useMemo(() => {
    return getTasksForDate(tasks, selectedDate)
      .sort((a, b) => {
        const todayDate = startOfDay(new Date());

        // HÀM PHÂN LOẠI NHÓM ƯU TIÊN (1: Cao nhất -> 3: Thấp nhất)
        const getPriorityGroup = (task: Task) => {
          // NHÓM 3: Đã hoàn thành -> Nằm dưới cùng
          if (task.status === 'COMPLETED' || task.status === TaskStatus.COMPLETED) return 3; 
          
          const deadlineDate = startOfDay(parseISO(task.deadline));

          // NHÓM 2: Đã quá hạn nhưng chưa xong -> Ưu tiên nằm kế tiếp
          if (isBefore(deadlineDate, todayDate)) return 2; 
          
          // NHÓM 1: Đang trong thời hạn làm việc -> Lên trên cùng
          return 1; 
        };

        const groupA = getPriorityGroup(a);
        const groupB = getPriorityGroup(b);

        // 1. SẮP XẾP THEO NHÓM ƯU TIÊN (Nhóm 1 -> Nhóm 2 -> Nhóm 3)
        if (groupA !== groupB) {
          return groupA - groupB; 
        }

        // 2. NẾU CÙNG NHÓM -> Sắp xếp theo mức KPI giảm dần (Từ 5 xuống 1)
        if (a.kpiLevel !== b.kpiLevel) {
          return b.kpiLevel - a.kpiLevel;
        }

        // 3. NẾU CÙNG NHÓM & CÙNG KPI -> Dự án nào có Deadline gần hơn sẽ xếp trước
        const aDeadline = startOfDay(parseISO(a.deadline)).getTime();
        const bDeadline = startOfDay(parseISO(b.deadline)).getTime();
        return aDeadline - bDeadline;
      });
  }, [tasks, selectedDate]);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <h2 className="text-3xl font-bold text-center text-blue-900 mb-12">Công Việc Hằng Ngày</h2>
      
      <div className="bg-white rounded-3xl shadow-xl overflow-hidden border border-blue-100">
        <div className="p-6 bg-blue-50 border-b border-blue-100 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <button 
              onClick={handlePrevDay}
              disabled={currentIndex <= 0}
              className="p-2 rounded-full hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft size={20} className="text-blue-700" />
            </button>
            <span className="text-blue-900 font-bold text-lg min-w-[150px] text-center">
              {isSameDay(selectedDate, today) ? 'Hôm nay' : format(selectedDate, 'dd/MM/yyyy')}
            </span>
            <button 
              onClick={handleNextDay}
              disabled={currentIndex >= validDates.length - 1 || currentIndex === -1}
              className="p-2 rounded-full hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight size={20} className="text-blue-700" />
            </button>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-blue-600 bg-blue-100 px-3 py-1 rounded-full">
              {currentTasks.length} công việc
            </span>
            <input 
              type="date" 
              value={format(selectedDate, 'yyyy-MM-dd')}
              onChange={e => setSelectedDate(startOfDay(new Date(e.target.value)))}
              className="px-4 py-2 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-blue-600 text-white">
                <th className="p-4 font-semibold text-base w-44">Tiến độ</th>
                <th className="p-4 font-semibold text-base w-16">STT</th>
                <th className="p-4 font-semibold text-base min-w-[150px]">Dự án</th>
                <th className="p-4 font-semibold text-base max-w-[400px]">Mô tả</th>
                <th className="p-4 font-semibold text-base w-24">File</th>
                <th className="p-4 font-semibold text-base w-32 whitespace-nowrap">Deadline</th>
                <th className="p-4 font-semibold text-base w-24 whitespace-nowrap">KPI</th>
                <th className="p-4 font-semibold text-base max-w-[200px]">Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {currentTasks.map((task, index) => {
                const deadlineDate = startOfDay(parseISO(task.deadline));
                const todayDate = startOfDay(new Date());
                const isPastDeadline = isBefore(deadlineDate, todayDate);
                const daysToDeadline = differenceInDays(deadlineDate, todayDate);
                let gradientClass = "bg-white";
                if (task.status === TaskStatus.INFO) gradientClass = "bg-gradient-to-t from-yellow-100 to-white";
                else if (task.status === TaskStatus.IN_PROGRESS) gradientClass = "bg-gradient-to-t from-orange-100 to-white";
                else if (task.status === TaskStatus.REVIEW) gradientClass = "bg-gradient-to-t from-purple-100 to-white";
                else if (task.status === TaskStatus.COMPLETED) gradientClass = "bg-gradient-to-t from-green-100 to-white opacity-70";

                const borderClass = "border-b border-slate-100";
                const rowBgClass = `${gradientClass} ${borderClass}`;

                return (
                  <tr 
                    key={task.id} 
                    onDoubleClick={() => onDoubleClickTask && onDoubleClickTask(task)}
                    className={cn("transition-colors hover:bg-slate-50", rowBgClass)}
                  >
                    <td className="p-3 align-middle w-44">
                      <select
                        value={task.status || 'NEW'}
                        onChange={e => onUpdate({ ...task, status: e.target.value as any })}
                        onClick={e => e.stopPropagation()}
                        className={cn(
                          "w-full min-w-[140px] px-3 py-2 rounded-lg text-sm font-semibold cursor-pointer outline-none border-0 transition-all shadow-sm",
                          task.status === 'COMPLETED'   ? "bg-green-100 text-green-800" :
                          task.status === 'REVIEW'      ? "bg-purple-100 text-purple-800" :
                          task.status === 'IN_PROGRESS' ? "bg-orange-100 text-orange-800" :
                          task.status === 'INFO'        ? "bg-yellow-100 text-yellow-800" :
                                                          "bg-slate-100 text-slate-600"
                        )}
                      >
                        <option value="NEW">Dự án mới</option>
                        <option value="INFO">Tìm thông tin</option>
                        <option value="IN_PROGRESS">Đang thực hiện</option>
                        <option value="REVIEW">Chờ xác nhận</option>
                        <option value="COMPLETED">Hoàn thành</option>
                      </select>
                    </td>
                    <td className="p-4 text-sm font-medium">{index + 1}</td>
                    <td className="p-4 text-sm align-top"><ExpandableText text={task.project} isProject /></td>
                    <td className="p-4 text-sm align-top max-w-[300px]"><ExpandableText text={task.description} /></td>
                    <td className="p-4 text-sm align-top"><ExpandableFiles files={task.files} /></td>
                    <td className={cn(
                      "p-4 text-sm align-top whitespace-nowrap",
                      task.status !== 'COMPLETED' && (isPastDeadline || (daysToDeadline <= 1 && daysToDeadline >= 0)) 
                        ? "text-red-600 font-bold drop-shadow-sm" 
                        : "font-medium text-slate-700"
                    )}>
                      {format(parseISO(task.deadline), 'dd/MM/yyyy')}
                    </td>
                    <td className="p-4 text-sm align-top whitespace-nowrap">
                      <span className={cn("px-3 py-1 rounded-full text-white text-xs font-bold", task.status === 'COMPLETED' && "opacity-60")} style={{ backgroundColor: task.status === 'COMPLETED' ? '#94a3b8' : KPI_CONFIG[task.kpiLevel].color }}>
                        {KPI_CONFIG[task.kpiLevel].label}
                      </span>
                    </td>
                    <td className="p-4 text-sm align-top max-w-[200px]">
                      <ExpandableText text={getSMData(task).note || ''} />
                    </td>
                  </tr>
                );
              })}
              {currentTasks.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-12 text-center text-slate-400 italic">Không có công việc nào cần xử lý</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// --- Section: Tìm Kiếm ---
function SearchSection({ tasks, selectedId, onClearSelection, onDelete }: { 
  tasks: Task[], 
  selectedId?: string | null,
  onClearSelection?: () => void,
  onDelete: (id: string) => void
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  useEffect(() => {
    if (selectedId) {
      const task = tasks.find(t => t.id === selectedId);
      if (task) {
        setSelectedTask(task);
        setSearchTerm('');
      }
    }
  }, [selectedId, tasks]);

  const predictions = useMemo(() => {
    if (!searchTerm.trim()) return [];
    const term = searchTerm.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return tasks.filter(task => {
      const project = task.project.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return project.includes(term);
    });
  }, [searchTerm, tasks]);

  const handleSelectTask = (task: Task) => {
    setSelectedTask(task);
    setSearchTerm('');
    if (onClearSelection) onClearSelection();
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 max-w-[1120px] mx-auto">
      <h2 className="text-3xl font-bold text-center text-blue-900 mb-12">Tìm Kiếm</h2>
      
      <div className="relative">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Nhập tên dự án để tìm kiếm..."
            className="w-full pl-12 pr-4 py-4 rounded-2xl border-2 border-blue-100 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all text-lg shadow-sm"
          />
        </div>

        {searchTerm && predictions.length > 0 && (
          <div className="absolute z-10 w-full mt-2 bg-white rounded-2xl shadow-2xl border border-blue-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {predictions.map(task => (
              <button
                key={task.id}
                onClick={() => handleSelectTask(task)}
                className="w-full px-6 py-4 text-left hover:bg-blue-50 transition-colors flex justify-between items-center border-b border-blue-50 last:border-0"
              >
                <span className="font-bold text-blue-900">{task.project}</span>
                <span className="text-sm text-slate-400 font-medium">
                  {task.deadline ? format(parseISO(task.deadline), 'dd/MM/yyyy') : 'Chưa cập nhật'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {selectedTask && (() => {
        // BỘ LỌC CHỐNG TRẮNG MÀN HÌNH (Dành riêng cho SearchSection)
        const kpiConfig = selectedTask.kpiLevel && KPI_CONFIG[selectedTask.kpiLevel] 
          ? KPI_CONFIG[selectedTask.kpiLevel] 
          : { label: 'Chưa có KPI', points: 0, color: '#94a3b8' };
          
        return (
          <div className="bg-white rounded-3xl shadow-xl border border-blue-100 overflow-hidden animate-in fade-in slide-in-from-top-4 duration-500">
            <div className="p-8 space-y-8">
              <div className="flex justify-between items-start border-b border-blue-50 pb-6">
                <div>
                  <h3 className="text-2xl font-bold text-blue-900 mb-2">{selectedTask.project}</h3>
                  <p className="text-sm text-slate-500 flex items-center gap-2">
                    <Clock size={16} />
                    Deadline: {selectedTask.deadline ? format(parseISO(selectedTask.deadline), 'dd/MM/yyyy') : 'Chưa cập nhật'}
                  </p>
                </div>
                
                <div className="flex gap-2">
                  <span className={cn(
                    "px-4 py-2 rounded-full text-slate-800 text-sm font-bold shadow-sm border border-slate-200",
                    selectedTask.status === 'INFO' ? 'bg-gradient-to-t from-yellow-100 to-white' :
                    selectedTask.status === 'IN_PROGRESS' ? 'bg-gradient-to-t from-orange-100 to-white' :
                    selectedTask.status === 'REVIEW' ? 'bg-gradient-to-t from-purple-100 to-white' :
                    selectedTask.status === 'COMPLETED' ? 'bg-gradient-to-t from-green-100 to-white opacity-70' : 'bg-white'
                  )}>
                    {selectedTask.status === 'INFO' ? 'Tìm thông tin' :
                     selectedTask.status === 'IN_PROGRESS' ? 'Đang thực hiện' :
                     selectedTask.status === 'REVIEW' ? 'Chờ xác nhận' :
                     selectedTask.status === 'COMPLETED' ? 'Hoàn thành' : 'Dự án mới'}
                  </span>
                  
                  <span 
                    className="px-4 py-2 rounded-full text-white text-sm font-bold shadow-sm"
                    style={{ backgroundColor: kpiConfig.color }}
                  >
                    {kpiConfig.label}
                  </span>
                </div>
              </div>
                
              <div className="grid md:grid-cols-2 gap-8">
                <div className="space-y-4 min-w-0">
                  <h4 className="text-base font-bold text-blue-900 flex items-center gap-2">
                    <FileText size={18} className="text-blue-500" />
                    Nội dung chi tiết
                  </h4>
                  <div className="bg-slate-50 p-6 rounded-2xl text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words overflow-hidden min-h-[150px]">
                    {selectedTask.description || <span className="italic text-slate-400">Không có mô tả</span>}
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="space-y-4">
                    <h4 className="text-base font-bold text-blue-900 flex items-center gap-2">
                      <Paperclip size={18} className="text-blue-500" />
                      File đính kèm
                    </h4>
                    <div className="bg-slate-50 p-6 rounded-2xl min-h-[80px]">
                      <ExpandableFiles files={selectedTask.files || []} />
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h4 className="text-base font-bold text-blue-900 flex items-center gap-2">
                      <AlertCircle size={18} className="text-blue-500" />
                      Ghi chú & KPI
                    </h4>
                    <div className="bg-slate-50 p-6 rounded-2xl space-y-4">
                      <div>
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">KPI Points</span>
                        <p className="text-lg font-bold text-blue-900">{kpiConfig.points} điểm</p>
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Ghi chú</span>
                        <p className="text-sm text-slate-700 italic">{getSMData(selectedTask).note || 'Không có ghi chú'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-blue-50 flex justify-end mt-4 gap-4">
                <button 
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('TRIGGER_EDIT', { detail: selectedTask }));
                  }}
                  className="bg-blue-100 text-blue-700 px-6 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-blue-200 transition-colors shadow-sm active:scale-95"
                  title="Chỉnh sửa dự án này"
                >
                  <Edit size={18} /> Chỉnh sửa
                </button>
                
                <button 
                  onClick={() => {
                    onDelete(selectedTask.id);
                    setSelectedTask(null);
                  }}
                  className="bg-red-500 text-white px-6 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-red-600 transition-colors shadow-lg shadow-red-200 active:scale-95"
                  title="Xóa dự án này"
                >
                  <Trash2 size={18} /> Xóa
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
// --- Section: Timeline Công Việc ---
// --- TIMELINE: CHẾ ĐỘ "THAY ĐỔI" (kéo thanh màu / kéo giãn 2 đầu) ---
type TimelineEdit = { deadline: Date; level: number };
type TimelineEditState = { edits: Record<string, TimelineEdit>; past: Record<string, TimelineEdit>[]; future: Record<string, TimelineEdit>[] };
const EMPTY_EDIT_STATE: TimelineEditState = { edits: {}, past: [], future: [] };

// Số ngày làm việc của từng mức KPI, lấy trực tiếp từ calculateTaskDates để luôn khớp quy định đã có
const KPI_LEVEL_DAYS: Record<number, number> = (() => {
  const ref = new Date(2026, 0, 7); // một ngày thứ Tư bất kỳ
  const map: Record<number, number> = {};
  for (let level = 1; level <= 5; level++) {
    try { map[level] = calculateTaskDates(ref, level as any).workingDays.length; } catch { map[level] = level; }
  }
  return map;
})();
const KPI_MIN_DAYS = Math.min(...Object.values(KPI_LEVEL_DAYS));
const KPI_MAX_DAYS = Math.max(...Object.values(KPI_LEVEL_DAYS));
// Mức KPI gần nhất với số ngày làm việc (số ngày bằng nhau thì lấy mức thấp hơn)
const levelForDays = (days: number) => {
  let best = 1;
  for (let level = 1; level <= 5; level++) {
    if (Math.abs(KPI_LEVEL_DAYS[level] - days) < Math.abs(KPI_LEVEL_DAYS[best] - days)) best = level;
  }
  return best;
};

const applyTimelineEdit = (task: Task, edit: TimelineEdit): Task => {
  const { startDate, workingDays } = calculateTaskDates(edit.deadline, edit.level as any);
  return {
    ...task,
    deadline: format(edit.deadline, 'yyyy-MM-dd'),
    kpiLevel: edit.level as any,
    startDate: startDate.toISOString(),
    workingDays: workingDays.map((d: any) => d.toISOString()),
    dailyKpiPoints: KPI_CONFIG[edit.level].points / workingDays.length,
  };
};

const sameTimelineEdit = (task: Task, edit: TimelineEdit) =>
  startOfDay(parseISO(task.deadline)).getTime() === edit.deadline.getTime() && Number(task.kpiLevel) === edit.level;

function TimelineCongViec({ tasks, onSelectTask, onDoubleClickTask, onUpdate, showToast }: {
  tasks: Task[],
  onSelectTask: (id: string) => void,
  onDoubleClickTask?: (task: Task) => void,
  onUpdate: (task: Task) => Promise<boolean> | void,
  showToast: (message: string, type: 'success' | 'delete' | 'edit' | 'error' | 'cancel', task?: Task) => void
}) {
  const [centerDate, setCenterDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');

  // --- Chế độ "Thay đổi" ---
  const [editMode, setEditMode] = useState(false);
  const [editState, setEditState] = useState<TimelineEditState>(EMPTY_EDIT_STATE);
  const [drag, setDrag] = useState<{ taskId: string; edit: TimelineEdit } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const isDraggingRef = useRef(false);
  const colRefs = useRef<(HTMLTableCellElement | null)[]>([]);
  const canEditBars = editMode && viewMode === 'day'; // Chế độ Tuần chỉ để xem (mỗi cột là cả tuần nên không kéo theo ngày được)

  const toggleEditMode = () => {
    if (!editMode) {
      setViewMode('day');
      setEditState(EMPTY_EDIT_STATE);
      setEditMode(true);
      return;
    }
    // Đang ở chế độ Thay đổi -> bấm "Lưu"
    if (Object.keys(editState.edits).length === 0) {
      setEditMode(false);
      showToast('Không có thay đổi nào để lưu', 'cancel');
    } else {
      setConfirmOpen(true);
    }
  };

  const discardAllEdits = () => {
    setConfirmOpen(false);
    setEditState(EMPTY_EDIT_STATE);
    setEditMode(false);
    showToast('Đã hủy toàn bộ thay đổi trên Timeline', 'cancel');
  };

  const confirmSaveEdits = async () => {
    setSaving(true);
    const failed: Record<string, TimelineEdit> = {};
    let okCount = 0;
    for (const [id, edit] of Object.entries(editState.edits)) {
      const base = tasks.find(t => t.id === id);
      if (!base) continue;
      try {
        const result = await onUpdate(applyTimelineEdit(base, edit));
        if (result === false) failed[id] = edit; else okCount++;
      } catch {
        failed[id] = edit;
      }
    }
    setSaving(false);
    setConfirmOpen(false);
    if (Object.keys(failed).length === 0) {
      setEditState(EMPTY_EDIT_STATE);
      setEditMode(false);
      showToast(`Đã lưu thay đổi cho ${okCount} công việc`, 'success');
    } else {
      // Giữ lại các thay đổi chưa lưu được để người dùng thử lại
      setEditState({ edits: failed, past: [], future: [] });
      showToast(`Có ${Object.keys(failed).length} công việc chưa lưu được, hãy bấm Lưu để thử lại`, 'error');
    }
  };

  // Ctrl + Z: hoàn tác 1 thao tác | Ctrl + Shift + Z: làm lại 1 thao tác (không có gì để hoàn/làm lại thì không làm gì)
  useEffect(() => {
    if (!editMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      e.preventDefault();
      if (confirmOpen || isDraggingRef.current) return;
      setEditState(st => {
        if (e.shiftKey) {
          if (st.future.length === 0) return st;
          return { edits: st.future[0], past: [...st.past, st.edits], future: st.future.slice(1) };
        }
        if (st.past.length === 0) return st;
        return { edits: st.past[st.past.length - 1], past: st.past.slice(0, -1), future: [st.edits, ...st.future] };
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editMode, confirmOpen]);

  // Tìm cột ngày dưới con trỏ chuột (dùng vị trí thật của từng cột nên vẫn đúng khi cuộn ngang)
  const colIndexAt = (clientX: number, count: number) => {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < count; i++) {
      const rect = colRefs.current[i]?.getBoundingClientRect();
      if (!rect) continue;
      if (clientX >= rect.left && clientX < rect.right) return i;
      const dist = Math.min(Math.abs(clientX - rect.left), Math.abs(clientX - rect.right)); // khe hở giữa 2 cột / ngoài mép -> lấy cột gần nhất
      if (dist < bestDist) { bestDist = dist; best = i; }
    }
    return best;
  };

  const commitEdit = (taskId: string, edit: TimelineEdit) => {
    setEditState(st => {
      const base = tasks.find(t => t.id === taskId);
      if (!base) return st;
      const current = st.edits[taskId];
      const curDeadline = current ? current.deadline.getTime() : startOfDay(parseISO(base.deadline)).getTime();
      const curLevel = current ? current.level : Number(base.kpiLevel);
      if (curDeadline === edit.deadline.getTime() && curLevel === edit.level) return st; // không đổi gì thì không ghi vào lịch sử
      const next = { ...st.edits };
      if (sameTimelineEdit(base, edit)) delete next[taskId]; else next[taskId] = edit;
      return { edits: next, past: [...st.past, st.edits], future: [] };
    });
  };

  // Bắt đầu kéo: 'move' = dời cả thanh (đổi deadline), 'left'/'right' = kéo giãn 1 đầu (đổi số ngày làm việc -> mức KPI)
  const startDrag = (
    e: React.PointerEvent,
    task: Task,
    mode: 'move' | 'left' | 'right',
    startIdx: number,
    endIdx: number
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const cols = timelineData;
    const count = cols.length;
    const pointerStart = colIndexAt(e.clientX, count);
    const todayStart = startOfDay(new Date());
    const minEnd = cols.findIndex(c => !isBefore(c.start, todayStart)); // deadline thấp nhất là ngày hiện tại
    const maxCol = count - 1;
    const keepDeadline = startOfDay(parseISO(task.deadline));
    let latest: TimelineEdit | null = null;
    isDraggingRef.current = true;
    document.body.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize';

    const compute = (delta: number): TimelineEdit | null => {
      const level = Number(task.kpiLevel);
      if (mode === 'move') {
        if (minEnd < 0) return null;
        const newEnd = Math.min(maxCol, Math.max(minEnd, endIdx + delta));
        if (newEnd === endIdx) return null;
        return { deadline: cols[newEnd].start, level };
      }
      if (mode === 'right') {
        if (minEnd < 0) return null;
        const lo = Math.max(minEnd, startIdx + KPI_MIN_DAYS - 1);
        const hi = Math.min(maxCol, startIdx + KPI_MAX_DAYS - 1);
        if (lo > hi) return null;
        const newEnd = Math.min(hi, Math.max(lo, endIdx + delta));
        const newLevel = levelForDays(newEnd - startIdx + 1);
        const finalEnd = startIdx + KPI_LEVEL_DAYS[newLevel] - 1;
        if (finalEnd < minEnd || finalEnd > maxCol || finalEnd === endIdx) return null;
        return { deadline: cols[finalEnd].start, level: newLevel };
      }
      // 'left': giữ nguyên deadline, đổi số ngày làm việc
      const newStart = Math.min(endIdx - KPI_MIN_DAYS + 1, Math.max(endIdx - KPI_MAX_DAYS + 1, startIdx + delta));
      const newLevel = levelForDays(endIdx - newStart + 1);
      if (newLevel === level) return null;
      return { deadline: keepDeadline, level: newLevel };
    };

    const onMove = (ev: PointerEvent) => {
      latest = compute(colIndexAt(ev.clientX, count) - pointerStart);
      setDrag(latest ? { taskId: task.id, edit: latest } : null);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.body.style.cursor = '';
      isDraggingRef.current = false;
      setDrag(null);
      if (latest) commitEdit(task.id, latest);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // NÚT CHUYỂN TRÁI PHẢI (Ngày nhảy 7 ngày, Tuần nhảy 1 tuần = 7 ngày)
  const handlePrev = () => {
    setCenterDate(prev => subDays(prev, 7));
  };

  const handleNext = () => {
    setCenterDate(prev => addDays(prev, 7));
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.value) {
      setCenterDate(new Date(e.target.value));
      e.target.blur(); // Trả focus để phím Ctrl+Z vẫn dùng được cho thao tác kéo
    }
  };

  const timelineData = useMemo(() => {
    if (viewMode === 'week') {
      const result = [];
      const centerWeekStart = startOfWeek(centerDate, { weekStartsOn: 1 });
      let current = subDays(centerWeekStart, 14); 
      
      for (let i = 0; i < 5; i++) {
        const wStart = current;
        const wEnd = endOfWeek(current, { weekStartsOn: 1 });
        const mon = wStart;
        const fri = addDays(wStart, 4);
        
        const thursday = addDays(wStart, 3);
        const month = getMonth(thursday);
        const year = getYear(thursday);
        
        result.push({
          id: i,
          label: `Tuần ${getWeek(thursday)} (${format(mon, 'dd')} - ${format(fri, 'dd')})`,
          start: wStart,
          end: wEnd,
          month,
          year,
          isCurrent: isSameDay(wStart, startOfWeek(new Date(), { weekStartsOn: 1 }))
        });
        
        current = addDays(wStart, 7);
      }
      return result;
    } else {
      const result = [];
      let current = subDays(centerDate, 7);
      while (result.length < 14) {
        const day = getDay(current);
        if (day !== 0 && day !== 6) { 
          result.push({
            id: current.getTime(),
            label: format(current, 'dd/MM'),
            start: startOfDay(current),
            end: endOfDay(current),
            month: getMonth(current),
            year: getYear(current),
            isCurrent: isSameDay(current, new Date())
          });
        }
        current = addDays(current, 1);
      }
      return result;
    }
  }, [centerDate, viewMode]);

  const monthGroups = useMemo(() => {
    const groups: { label: string, colSpan: number, month: number }[] = [];
    let currentGroup: any = null;
    
    timelineData.forEach(item => {
      const monthYear = `Tháng ${item.month + 1} Năm ${item.year}`;
      if (!currentGroup || currentGroup.label !== monthYear) {
        if (currentGroup) groups.push(currentGroup);
        currentGroup = { label: monthYear, colSpan: 1, month: item.month };
      } else {
        currentGroup.colSpan += 1;
      }
    });
    if (currentGroup) groups.push(currentGroup);
    return groups;
  }, [timelineData]);

  // THUẬT TOÁN SẮP XẾP TIMELINE THÔNG MINH
  const sortedTasks = useMemo(() => {
    const todayDate = startOfDay(new Date());
    const viewStart = timelineData[0]?.start;
    const viewEnd = timelineData[timelineData.length - 1]?.end;

    if (!viewStart || !viewEnd) return [];

    return tasks
      .filter(task => {
        const deadlineDate = startOfDay(parseISO(task.deadline));
        const isUnfinished = task.status !== 'COMPLETED';
        const isOverdue = isBefore(deadlineDate, todayDate);
        
        // Kiểm tra xem cột ngày "Hôm nay" có đang xuất hiện trong khung giao diện lịch đang xem không
        const isTodayInView = timelineData.some(item => todayDate >= item.start && todayDate <= item.end);

        // ĐIỀU KIỆN HIỂN THỊ
        return (deadlineDate >= viewStart && deadlineDate <= viewEnd) || (isUnfinished && isOverdue && isTodayInView);
      })
      .sort((a, b) => {
        const todayDate = startOfDay(new Date());

        // HÀM PHÂN LOẠI NHÓM ƯU TIÊN (1: Cao nhất -> 4: Thấp nhất)
        const getPriorityGroup = (task: Task) => {
          // NHÓM 4: Đã hoàn thành -> Nằm dưới cùng tuyệt đối của danh sách
          if (task.status === 'COMPLETED') return 4; 
          
          const deadlineDate = startOfDay(parseISO(task.deadline));
          const startDate = startOfDay(parseISO(task.startDate));

          // NHÓM 2: Đã quá hạn nhưng chưa xong -> Ưu tiên kế tiếp sau việc đang làm
          if (isBefore(deadlineDate, todayDate)) return 2; 
          
          // NHÓM 3: Dự án tương lai (chưa tới ngày bắt đầu) -> Nằm trên dự án đã xong
          if (isBefore(todayDate, startDate)) return 3; 
          
          // NHÓM 1: Đang trong thời hạn làm việc -> Lên trên cùng
          return 1; 
        };

        const groupA = getPriorityGroup(a);
        const groupB = getPriorityGroup(b);

        // 1. SẮP XẾP THEO NHÓM ƯU TIÊN (Nhóm 1 -> Nhóm 2 -> Nhóm 3 -> Nhóm 4)
        if (groupA !== groupB) {
          return groupA - groupB; 
        }

        // 2. NẾU CÙNG NHÓM -> Sắp xếp theo mức KPI giảm dần (Từ 5 xuống 1)
        if (a.kpiLevel !== b.kpiLevel) {
          return b.kpiLevel - a.kpiLevel;
        }

        // 3. NẾU CÙNG NHÓM & CÙNG KPI -> Dự án nào có Deadline gần hơn sẽ xếp trước
        const aDeadline = startOfDay(parseISO(a.deadline)).getTime();
        const bDeadline = startOfDay(parseISO(b.deadline)).getTime();
        return aDeadline - bDeadline;
      });
  }, [tasks, timelineData]);

  // Bản hiển thị của từng công việc sau khi áp các thay đổi chưa lưu (thứ tự hàng giữ nguyên để không bị nhảy khi kéo)
  const effectiveById = useMemo(() => {
    const map: Record<string, Task> = {};
    tasks.forEach(t => {
      const edit = drag && drag.taskId === t.id ? drag.edit : editState.edits[t.id];
      if (edit) map[t.id] = applyTimelineEdit(t, edit);
    });
    return map;
  }, [tasks, editState.edits, drag]);

  // Danh sách thay đổi hiển thị trong bảng xác nhận
  const pendingChanges = useMemo(() => Object.entries(editState.edits).flatMap(([id, edit]) => {
    const base = tasks.find(t => t.id === id);
    return base ? [{ task: base, edit }] : [];
  }), [tasks, editState.edits]);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <h2 className="text-3xl font-bold text-center text-blue-900 mb-12">Timeline Công Việc</h2>
      
      <div className="bg-white rounded-3xl shadow-xl overflow-hidden border border-blue-100">
        <div className="p-6 bg-blue-50 border-b border-blue-100 flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-4">
            <div className="flex bg-blue-100 p-1 rounded-xl">
              <button
                onClick={() => setViewMode('day')}
                className={cn(
                  "px-4 py-2 rounded-lg text-sm font-bold transition-all",
                  viewMode === 'day' ? "bg-white text-blue-900 shadow-sm" : "text-blue-600 hover:bg-blue-50"
                )}
              >
                Ngày
              </button>
              <button
                onClick={() => setViewMode('week')}
                disabled={editMode}
                title={editMode ? 'Hãy Lưu hoặc Hủy thay đổi trước khi chuyển sang chế độ Tuần' : undefined}
                className={cn(
                  "px-4 py-2 rounded-lg text-sm font-bold transition-all",
                  viewMode === 'week' ? "bg-white text-blue-900 shadow-sm" : "text-blue-600 hover:bg-blue-50",
                  editMode && "opacity-40 cursor-not-allowed"
                )}
              >
                Tuần
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button 
                onClick={handlePrev}
                className="p-2 rounded-full hover:bg-blue-100 transition-colors"
              >
                <ChevronLeft size={20} className="text-blue-700" />
              </button>
              <button 
                onClick={handleNext}
                className="p-2 rounded-full hover:bg-blue-100 transition-colors"
              >
                <ChevronRight size={20} className="text-blue-700" />
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm font-semibold text-blue-900">Chọn ngày:</label>
            <input 
              type="date" 
              value={format(centerDate, 'yyyy-MM-dd')}
              onChange={handleDateChange}
              className="px-3 py-2 rounded-xl border border-blue-200 text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              onClick={toggleEditMode}
              className={cn(
                "ml-2 px-5 py-2 rounded-xl text-sm font-bold text-white shadow-sm transition-colors",
                editMode ? "bg-emerald-600 hover:bg-emerald-700" : "bg-blue-600 hover:bg-blue-700"
              )}
            >
              {editMode ? 'Lưu' : 'Thay đổi'}
            </button>
          </div>
        </div>
        {canEditBars && (
          <div className="px-6 py-3 bg-amber-50 border-b border-amber-100 text-sm text-amber-800">
            Kéo thanh màu để dời deadline (thấp nhất là hôm nay) • Kéo 2 đầu thanh để đổi số ngày làm việc (tự đổi mức KPI) • <b>Ctrl + Z</b> hoàn tác • <b>Ctrl + Shift + Z</b> làm lại
          </div>
        )}
        
        {/* Đã gỡ bỏ khung kéo thả, trả lại thanh cuộn ngang mượt mà mặc định của web */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-blue-700 text-white">
                <th className="p-2 border-r border-blue-600 sticky left-0 z-20 bg-blue-700 w-16" rowSpan={2}>STT</th>
                <th className="p-2 border-r border-blue-600 sticky left-16 z-20 bg-blue-700 w-48" rowSpan={2}>Dự án</th>
                {monthGroups.map((group, i) => (
                  <th key={i} colSpan={group.colSpan} className="p-2 text-center border-b border-r border-blue-600 font-bold">
                    {group.label}
                  </th>
                ))}
              </tr>
              <tr className="bg-blue-600 text-white">
                {timelineData.map((item, i) => (
                  <th key={i} ref={el => { colRefs.current[i] = el; }} className={cn("p-2 font-semibold text-sm text-center border-r border-blue-500/30 pointer-events-none", item.isCurrent && "bg-blue-800")}>
                    {item.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedTasks.map((baseTask, index) => {
                const task = effectiveById[baseTask.id] || baseTask;
                const isCompleted = task.status === 'COMPLETED';
                // CHỈ công việc đã HOÀN THÀNH mới bị chuyển sang màu xám nhạt
                const isInactive = isCompleted;
                
                return (
                  <tr key={task.id} className={cn(
                    "transition-colors h-16",
                    index % 2 === 0 ? "bg-blue-50/50" : "bg-white"
                  )}>
                    <td className="p-4 text-sm font-medium sticky left-0 bg-inherit z-10 border-r border-slate-100 pointer-events-none">
                      {index + 1}
                    </td>
                    <td className="p-4 sticky left-16 bg-inherit z-10 border-r border-slate-100 min-w-[200px] align-top pointer-events-none">
                      <div className="pointer-events-auto">
                        <ExpandableText text={task.project} isProject />
                      </div>
                    </td>
                    {(() => {
                      const cells = [];
                      let skipCount = 0;
                      
                      for (let i = 0; i < timelineData.length; i++) {
                        if (skipCount > 0) {
                          skipCount--;
                          continue;
                        }
                        
                        const item = timelineData[i];
                        
                        // 1. Kiểm tra ngày hiển thị gốc trên lịch
                        const isTaskInOriginalItem = task.workingDays.some((day: any) => {
                          const d = parseISO(day);
                          return d >= item.start && d <= item.end;
                        });

                        // 2. Nhận diện các dự án quá hạn chưa hoàn thành
                        const todayStart = startOfDay(new Date());
                        const deadlineDate = startOfDay(parseISO(task.deadline));
                        const isUnfinished = task.status !== 'COMPLETED';
                        const isOverdue = isBefore(deadlineDate, todayStart);

                        // Tìm vị trí chính xác của cột ngày "Hôm nay" trên lịch đang hiển thị
                        const todayIndex = timelineData.findIndex(tItem => todayStart >= tItem.start && todayStart <= tItem.end);
                        
                        // THUẬT TOÁN DỊCH CHUYỂN: Tính toán ô bắt đầu sao cho thanh màu KẾT THÚC chạm sát lề phải cột Hôm nay
                        const overdueStartClassIndex = todayIndex >= 0 ? Math.max(0, todayIndex - task.workingDays.length + 1) : -1;

                        let isTaskInItem = false;
                        if (isUnfinished && isOverdue) {
                          isTaskInItem = (i === overdueStartClassIndex) && (todayIndex >= 0);
                        } else {
                          isTaskInItem = isTaskInOriginalItem;
                        }

                        if (isTaskInItem) {
                          let colSpan = 1;
                          
                          if (isUnfinished && isOverdue) {
                            // GIỮ NGUYÊN KÍCH THƯỚC: Gộp số cột tương đương với tổng số ngày làm việc gốc đổ ngược lại
                            colSpan = todayIndex - overdueStartClassIndex + 1;
                          } else {
                            // Tính độ dài tự nhiên đối với các công việc trong hạn bình thường
                            for (let j = i + 1; j < timelineData.length; j++) {
                              const nextItem = timelineData[j];
                              const isTaskInNextItem = task.workingDays.some((day: any) => {
                                const d = parseISO(day);
                                return d >= nextItem.start && d <= nextItem.end;
                              });
                              if (isTaskInNextItem) {
                                colSpan++;
                              } else {
                                break;
                              }
                            }
                          }
                          
                          skipCount = colSpan - 1;

                          // Vị trí cột cuối/đầu của thanh (đầu có thể < 0 nếu thanh bị cắt bởi mép trái khung nhìn)
                          const barEnd = i + colSpan - 1;
                          const barStart = barEnd - task.workingDays.length + 1;
                          const barDraggable = canEditBars && !isCompleted;
                          
                          cells.push(
                            <td key={i} colSpan={colSpan} className={cn(
                              "p-0 border-r border-slate-100 relative",
                              item.isCurrent 
                                ? "bg-blue-100/50" 
                                : (item.month % 2 === 0 ? "bg-slate-50/50" : "bg-transparent")
                            )}>
                              <div 
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  if (!canEditBars && onDoubleClickTask) onDoubleClickTask(task);
                                }}
                                onPointerDown={barDraggable ? (e) => startDrag(e, task, 'move', barStart, barEnd) : undefined}
                                className={cn(
                                  "h-10 mx-0 rounded-none flex flex-col justify-center items-center text-[10px] text-white font-bold shadow-sm overflow-hidden whitespace-nowrap relative",
                                  barDraggable ? "cursor-grab touch-none select-none" : "cursor-pointer hover:opacity-80 transition-opacity",
                                  editState.edits[task.id] && "ring-2 ring-inset ring-amber-400"
                                )}
                                style={{ backgroundColor: isInactive ? '#cbd5e1' : KPI_CONFIG[task.kpiLevel].color }}
                                title={`${task.project} - Tiến độ: ${task.status === 'COMPLETED' ? 'Hoàn thành' : task.status === 'REVIEW' ? 'Chờ xác nhận' : task.status === 'IN_PROGRESS' ? 'Đang thực hiện' : task.status === 'INFO' ? 'Tìm thông tin' : 'Dự án mới'}`}
                              >
                                {viewMode === 'week' && (
                                  <span className="shrink-0 z-10 px-2">{format(deadlineDate, 'dd/MM')}</span>
                                )}

                                {/* CHẾ ĐỘ THAY ĐỔI: nhãn + 2 tay nắm kéo giãn (con trỏ hiện mũi tên ↔) */}
                                {barDraggable && (
                                  <>
                                    <span className="z-10 leading-tight pointer-events-none">{format(timelineData[barEnd].start, 'dd/MM')}</span>
                                    <span className="z-10 leading-tight font-medium opacity-90 pointer-events-none">{task.workingDays.length} ngày</span>
                                    {barStart >= 0 && (
                                      <div
                                        onPointerDown={(e) => startDrag(e, task, 'left', barStart, barEnd)}
                                        className="absolute left-0 top-0 h-full w-2.5 z-20 cursor-ew-resize bg-white/30 hover:bg-white/70"
                                        title="Kéo để đổi số ngày làm việc"
                                      />
                                    )}
                                    <div
                                      onPointerDown={(e) => startDrag(e, task, 'right', barStart, barEnd)}
                                      className="absolute right-0 top-0 h-full w-2.5 z-20 cursor-ew-resize bg-white/30 hover:bg-white/70"
                                      title="Kéo để đổi số ngày làm việc"
                                    />
                                  </>
                                )}

                                {/* THANH TIẾN ĐỘ NHỎ DƯỚI ĐÁY (Ẩn khi Hoàn thành, 5 mức tỷ lệ mới) */}
                                {task.status !== 'COMPLETED' && (
                                  <div className="absolute bottom-0 left-0 w-full h-1.5 bg-black/10 flex overflow-hidden">
                                    <div 
                                      // Sử dụng màu gốc KPI nhưng làm đậm hơn bằng bộ lọc brightness-75 của Tailwind
                                      style={task.status !== 'NEW' ? { backgroundColor: KPI_CONFIG[task.kpiLevel].color } : undefined}
                                      className={cn(
                                        "h-full transition-all duration-300",
                                        task.status === 'NEW' ? "w-full bg-white/40" : // Dự án mới: trắng nhạt toàn thanh
                                        task.status === 'INFO' ? "w-[25%] brightness-75" : // Tìm thông tin: 1/4 thanh
                                        task.status === 'IN_PROGRESS' ? "w-[50%] brightness-75" : // Đang thực hiện: 2/4 thanh
                                        task.status === 'REVIEW' ? "w-[75%] brightness-75" : "w-0" // Chờ xác nhận: 3/4 thanh
                                      )}
                                    ></div>
                                  </div>
                                )}
                              </div>
                            </td>
                          );
                        } else {
                          cells.push(
                            <td key={i} className={cn(
                              "p-2 border-r border-slate-100 relative pointer-events-none",
                              item.isCurrent 
                                ? "bg-blue-100/50" 
                                : (item.month % 2 === 0 ? "bg-slate-50/50" : "bg-transparent")
                            )}></td>
                          );
                        }
                      }
                      return cells;
                    })()}
                  </tr>
                );
              })}
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={timelineData.length + 2} className="p-12 text-center text-slate-400 italic pointer-events-none">Chưa có dữ liệu timeline</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* BẢNG XÁC NHẬN LƯU THAY ĐỔI TIMELINE */}
      {confirmOpen && (
        <div className="fixed inset-0 z-[130] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-slate-100">
              <h3 className="text-xl font-bold text-blue-900">Xác nhận thay đổi ({pendingChanges.length} công việc)</h3>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto">
              {pendingChanges.map(({ task, edit }) => {
                const oldDeadline = startOfDay(parseISO(task.deadline));
                const deadlineChanged = oldDeadline.getTime() !== edit.deadline.getTime();
                const levelChanged = Number(task.kpiLevel) !== edit.level;
                return (
                  <div key={task.id} className="rounded-2xl border border-slate-200 p-4 space-y-2">
                    <p className="font-bold text-slate-800 break-words">{task.project}</p>
                    {deadlineChanged && (
                      <p className="text-sm text-slate-600">
                        Ngày deadline: <span className="line-through text-slate-400">{format(oldDeadline, 'dd/MM/yyyy')}</span>
                        {' → '}<b className="text-blue-700">{format(edit.deadline, 'dd/MM/yyyy')}</b>
                      </p>
                    )}
                    {levelChanged && (
                      <p className="text-sm text-slate-600">
                        Mức deadline (KPI): <span className="line-through text-slate-400">Mức {task.kpiLevel}</span>
                        {' → '}<b className="text-blue-700">Mức {edit.level}</b>
                        <span className="text-slate-400"> ({KPI_LEVEL_DAYS[edit.level]} ngày làm việc)</span>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="p-6 border-t border-slate-100 flex gap-3">
              <button onClick={discardAllEdits} disabled={saving} className="flex-1 bg-slate-100 text-slate-700 font-bold py-3 rounded-xl hover:bg-slate-200 disabled:opacity-50 transition-colors">Hủy</button>
              <button onClick={confirmSaveEdits} disabled={saving} className="flex-[2] bg-emerald-600 text-white font-bold py-3 rounded-xl hover:bg-emerald-700 disabled:opacity-60 shadow-md transition-colors">{saving ? 'Đang lưu...' : 'Xác nhận'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Section: Đánh Giá Công Việc ---
function DanhGiaCongViec({ tasks }: { tasks: Task[] }) {
  // Generate months from Jan 2026 to Dec 2030
  const months = useMemo(() => {
    const start = new Date(2026, 0, 1); // Jan 2026
    const end = new Date(2030, 11, 1); // Dec 2030
    const result = [];
    let current = start;
    while (current <= end) {
      result.push(new Date(current));
      current = addMonths(current, 1);
    }
    return result;
  }, []);

  const [selectedMonth, setSelectedMonth] = useState(() => {
    const today = new Date();
    const currentMonth = startOfMonth(today);
    return currentMonth >= new Date(2026, 0, 1) && currentMonth <= new Date(2030, 11, 1) 
      ? currentMonth 
      : new Date(2026, 0, 1);
  });

  const chartData = useMemo(() => {
    const start = startOfMonth(selectedMonth);
    const end = endOfMonth(selectedMonth);
    const days = eachDayOfInterval({ start, end });
    
    // BỘ LỌC CỐT LÕI: Chỉ lấy các dự án được giao Deadline đúng vào tháng đang xem
    const tasksInMonth = tasks.filter(task => {
      const deadline = parseISO(task.deadline);
      return deadline >= start && deadline <= end;
    });
    
    const data: any[] = [];
    
    days.forEach(day => {
      if (isWeekend(day)) {
        if (day.getDay() === 6) { // Thứ 7
          data.push({ day: `gap-${format(day, 'dd')}`, kpi: null, isGap: true });
        }
        return; 
      }

      let totalKpi = 0;
      // CHỈ cộng điểm KPI từ các dự án của tháng này (Dự án tháng cũ trễ hạn sẽ bị bỏ qua)
      tasksInMonth.forEach(task => {
        if (task.workingDays.some((d: any) => isSameDay(parseISO(d), day))) {
          totalKpi += task.dailyKpiPoints;
        }
      });
      
      data.push({
        day: format(day, 'dd'),
        kpi: Number(totalKpi.toFixed(2)),
        isWeekend: false
      });
    });

    return data;
  }, [selectedMonth, tasks]);

  const stats = useMemo(() => {
    const start = startOfMonth(selectedMonth);
    const end = endOfMonth(selectedMonth);
    
    const monthTasks = tasks.filter(task => {
      const deadline = parseISO(task.deadline);
      return deadline >= start && deadline <= end;
    });
    
    const totalKpi = monthTasks.reduce((sum, task) => sum + KPI_CONFIG[task.kpiLevel].points, 0);
    
    return {
      count: monthTasks.length,
      totalKpi: Number(totalKpi.toFixed(2))
    };
  }, [selectedMonth, tasks]);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <h2 className="text-3xl font-bold text-center text-blue-900 mb-12">Đánh Giá Công Việc</h2>
      
      <div className="bg-white p-4 md:p-8 rounded-3xl shadow-xl border border-blue-100 space-y-8">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          
          {/* Thêm Cụm Mũi tên và Tiêu đề */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1 bg-blue-100 p-1 rounded-xl">
              <button 
                onClick={() => {
                  const currentIndex = months.findIndex(m => m.getTime() === selectedMonth.getTime());
                  if (currentIndex > 0) setSelectedMonth(months[currentIndex - 1]);
                }}
                className="p-1.5 hover:bg-blue-200 rounded-lg text-blue-700 transition-colors" title="Tháng trước"
              >
                <ChevronLeft size={20} />
              </button>
              <button 
                onClick={() => {
                  const currentIndex = months.findIndex(m => m.getTime() === selectedMonth.getTime());
                  if (currentIndex < months.length - 1) setSelectedMonth(months[currentIndex + 1]);
                }}
                className="p-1.5 hover:bg-blue-200 rounded-lg text-blue-700 transition-colors" title="Tháng sau"
              >
                <ChevronRight size={20} />
              </button>
            </div>
            <h3 className="text-xl font-bold text-blue-800">Biểu đồ KPI tháng {format(selectedMonth, 'MM/yyyy')}</h3>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-2 scrollbar-hide">
            <select 
              className="px-4 py-2 rounded-xl text-sm font-medium bg-blue-50 text-blue-600 outline-none cursor-pointer"
              onChange={(e) => setSelectedMonth(new Date(e.target.value))}
              value={selectedMonth.toISOString()}
            >
              {months.map((m, i) => (
                <option key={i} value={m.toISOString()}>Tháng {format(m, 'MM/yyyy')}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="h-[300px] md:h-[400px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 20, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis 
                dataKey="day" 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: '#64748b', fontSize: 10 }}
                tickFormatter={(val: any) => val.startsWith('gap-') ? '' : val}
              />
              <YAxis 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: '#64748b', fontSize: 10 }}
              />
              <Tooltip 
                cursor={{ fill: '#f1f5f9' }}
                contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                labelFormatter={(label: any) => label.startsWith('gap-') ? '' : `Ngày ${label}`}
                formatter={(value: any) => value === null ? [] : [value.toFixed(2), 'KPI']}
              />
              <Bar dataKey="kpi" radius={[4, 4, 0, 0]} label={{ position: 'top', fill: '#1e3a8a', fontSize: 9, fontWeight: 'bold', formatter: (val: any) => val === null ? '' : val.toFixed(2) }}>
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.isGap ? 'transparent' : (index % 2 === 0 ? '#3b82f6' : '#1d4ed8')} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-slate-100">
          <div className="bg-blue-50 p-6 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-xs text-blue-600 font-medium uppercase tracking-wider mb-1">Tổng dự án xử lý</p>
              <p className="text-3xl font-bold text-blue-900">{stats.count}</p>
            </div>
            <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center text-blue-600">
              <FileText size={24} />
            </div>
          </div>
          <div className="bg-indigo-50 p-6 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-xs text-indigo-600 font-medium uppercase tracking-wider mb-1">Tổng điểm KPI</p>
              <p className="text-3xl font-bold text-indigo-900">{stats.totalKpi.toFixed(2)}đ</p>
            </div>
            <div className="w-12 h-12 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-600">
              <BarChart3 size={24} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- BẢNG CHỈNH SỬA TOÀN CẦU (GLOBAL MODAL) ---
function GlobalEditModal({ task, onClose, onUpdate, onDelete, showToast }: { 
  task: Task, 
  onClose: () => void, 
  onUpdate: (task: Task) => void, 
  onDelete: (id: string) => void, // Đã bổ sung hàm Xóa vào đây
  showToast: any
}) {
  // Lọc lấy ghi chú sạch và bảo tồn gói dữ liệu Social Media
  const { note: cleanNote, smData } = getSMData(task);
  
  const [editFormData, setEditFormData] = useState({
    project: task.project,
    description: task.description,
    deadline: task.deadline,
    kpiLevel: task.kpiLevel,
    status: task.status || 'NEW', 
    note: cleanNote,
    files: task.files || []
  });

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFormData.project) return;
    const deadlineDate = parseISO(editFormData.deadline);
    const currentWorkspace = localStorage.getItem('kpi_workspace') || 'public';
    if (currentWorkspace !== 'private' && isWeekend(deadlineDate)) {
      showToast('Không thể giao Deadline vào ngày nghỉ (Thứ 7, Chủ nhật)', 'error');
      return;
    }
    const { startDate, workingDays } = calculateTaskDates(deadlineDate, editFormData.kpiLevel);
    const kpiPoints = KPI_CONFIG[editFormData.kpiLevel].points;
    
    const updatedTask: Task = {
      ...task,
      ...editFormData,
      // Gắn lại gói dữ liệu ẩn vào Ghi chú trước khi lưu
      note: smData ? encodeSMData(editFormData.note, smData) : editFormData.note,
      startDate: startDate.toISOString(),
      workingDays: workingDays.map((d: any) => d.toISOString()),
      dailyKpiPoints: kpiPoints / workingDays.length,
    };
    onUpdate(updatedTask);
    showToast('Đã chỉnh sửa thành công', 'edit', updatedTask);
    onClose();
  };

  const processFiles = (files: FileList) => {
    if (!files) return;
    Array.from(files).forEach((file: File) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const fileString = (reader.result as string) + "|||" + file.name;
        setEditFormData(prev => ({ ...prev, files: [...prev.files, fileString] }));
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) processFiles(e.target.files);
  };
  // Nhận file từ sự kiện kéo thả toàn màn hình
  useEffect(() => {
    const handleGlobalDrop = (e: any) => processFiles(e.detail);
    window.addEventListener('GLOBAL_FILE_DROP', handleGlobalDrop);
    return () => window.removeEventListener('GLOBAL_FILE_DROP', handleGlobalDrop);
  }, []);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity" onClick={onClose}></div>
      <div className="bg-white w-full max-w-[1280px] min-h-[65vh] rounded-3xl shadow-2xl relative z-10 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
        <div className="px-8 py-5 border-b border-slate-100 bg-slate-50 rounded-t-3xl">
          <h3 className="text-2xl font-bold text-blue-900">Chỉnh Sửa Công Việc</h3>
        </div>
        <div className="p-8 overflow-y-auto flex-1">
          <form id="global-edit-form" onSubmit={handleEditSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
              <div className="md:col-span-2 space-y-2">
                <label className="text-base font-semibold text-slate-600">Dự án</label>
                <input type="text" required value={editFormData.project} onChange={e => setEditFormData(prev => ({ ...prev, project: e.target.value }))} className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div className="md:col-span-1 space-y-2">
                <label className="text-base font-semibold text-slate-600">Deadline</label>
                <input type="date" required value={editFormData.deadline} onChange={e => setEditFormData(prev => ({ ...prev, deadline: e.target.value }))} className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div className="md:col-span-3 space-y-2">
                <label className="text-base font-semibold text-slate-600">Mô tả chi tiết</label>
                <textarea value={editFormData.description} onChange={e => setEditFormData(prev => ({ ...prev, description: e.target.value }))} rows={5} className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div className="md:col-span-1 space-y-2">
                <label className="text-base font-semibold text-slate-600">Đánh giá KPI</label>
                <select value={editFormData.kpiLevel} onChange={e => setEditFormData(prev => ({ ...prev, kpiLevel: parseInt(e.target.value) }))} className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none">
                  {(Object.entries(KPI_CONFIG) as [string, {label:string; displayHours:string; points:number; color:string}][]).map(([level, config]) => (
                    <option key={level} value={level}>{config.label}</option>
                  ))}
                </select>
              </div>

              {/* BỔ SUNG: Ô CHỈNH SỬA TIẾN ĐỘ DỰ ÁN */}
              <div className="md:col-span-1 space-y-2">
                <label className="text-base font-semibold text-slate-600">Tiến độ công việc</label>
                <select value={editFormData.status} onChange={e => setEditFormData(prev => ({ ...prev, status: e.target.value as any }))} className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none bg-white cursor-pointer font-bold text-slate-700">
                  <option value="NEW">Dự án mới</option>
                  <option value="INFO">Tìm thông tin</option>
                  <option value="IN_PROGRESS">Đang thực hiện</option>
                  <option value="REVIEW">Chờ xác nhận</option>
                  <option value="COMPLETED">Hoàn thành</option>
                </select>
              </div>
              <div className="md:col-span-2 space-y-2">
                <label className="text-base font-semibold text-slate-600">Ghi chú</label>
                <input type="text" value={editFormData.note} onChange={e => setEditFormData(prev => ({ ...prev, note: e.target.value }))} className="w-full p-4 text-base rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div className="md:col-span-3 space-y-2">
                <label className="text-base font-semibold text-slate-600">File đính kèm</label>
                <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 text-center hover:border-blue-400 transition-colors relative">
                  <input type="file" multiple onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
                  <p className="text-slate-500 text-sm">Click để tải thêm file</p>
                  {editFormData.files.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-2 justify-center">
                      {editFormData.files.map((fileData: any, i: any) => {
                        let displayName = "File đính kèm";
                        if (fileData.includes("|||")) displayName = fileData.split("|||")[1];
                        else if (fileData.includes("drive.google.com")) displayName = "Thư mục Drive đã lưu";
                        return (
                          <div key={i} className="group relative px-3 py-1.5 bg-blue-50 border border-blue-100 rounded-lg flex items-center text-blue-600 text-sm gap-2 hover:pr-8 transition-all">
                            <span className="truncate max-w-[300px]">{displayName}</span>
                            <button type="button" onClick={() => setEditFormData(prev => ({ ...prev, files: prev.files.filter((_: any, idx: any) => idx !== i) }))} className="absolute right-2 opacity-0 group-hover:opacity-100 text-red-500">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>
        
        {/* THANH FOOTER ĐÃ ĐƯỢC BỔ SUNG NÚT XÓA BÊN PHẢI */}
        <div className="px-8 py-5 border-t border-slate-100 bg-slate-50 rounded-b-3xl flex gap-4 mt-auto">
          <button type="button" onClick={onClose} className="flex-1 bg-white border border-slate-300 text-slate-700 p-4 text-base rounded-xl font-bold hover:bg-slate-100 transition-all">
            Hủy
          </button>
          <button form="global-edit-form" type="submit" className="flex-[2] bg-blue-600 text-white p-4 text-base rounded-xl font-bold hover:bg-blue-700 shadow-md transition-all">
            Lưu Thay Đổi
          </button>
          
          {/* NÚT XÓA MỚI */}
          <button 
            type="button" 
            onClick={() => {
              onDelete(task.id); // Gọi lệnh Xóa dự án
              onClose();         // Tự động đóng Bảng Sửa lại
            }} 
            className="bg-red-50 text-red-500 px-6 rounded-xl hover:bg-red-500 hover:text-white transition-all flex items-center justify-center border border-red-100" 
            title="Xóa dự án"
          >
            <Trash2 size={24} />
          </button>
        </div>
      </div>
    </div>
  );
}
// --- BẢNG XEM CHI TIẾT TOÀN CẦU (GLOBAL VIEW MODAL) ---
function GlobalViewModal({ task, onClose, onDelete }: { 
  task: Task, 
  onClose: () => void,
  onDelete: (id: string) => void
}) {
  // Cấu hình màu sắc hiển thị 5 mức độ tiến độ an toàn
  const STATUS_CONFIG = {
    'NEW': { label: 'Dự án mới', gradient: 'bg-white' },
    'INFO': { label: 'Tìm thông tin', gradient: 'bg-gradient-to-t from-yellow-100 to-white' },
    'IN_PROGRESS': { label: 'Đang thực hiện', gradient: 'bg-gradient-to-t from-orange-100 to-white' },
    'REVIEW': { label: 'Chờ xác nhận', gradient: 'bg-gradient-to-t from-purple-100 to-white' },
    'COMPLETED': { label: 'Hoàn thành', gradient: 'bg-gradient-to-t from-green-100 to-white opacity-70' }
  };

  const currentStatus = task?.status || 'NEW';
  const statusInfo = STATUS_CONFIG[currentStatus as keyof typeof STATUS_CONFIG] || STATUS_CONFIG['NEW'];

  // Lọc ghi chú sạch, loại bỏ mã SM_DATA ẩn trước khi hiển thị
  const { note: cleanNote } = getSMData(task);
  
  // BỘ LỌC AN TOÀN CHỐNG TRẮNG MÀN HÌNH (Xử lý các dự án cũ bị mất dữ liệu KPI)
  const kpiConfig = task?.kpiLevel && KPI_CONFIG[task.kpiLevel] 
    ? KPI_CONFIG[task.kpiLevel] 
    : { label: 'Chưa có KPI', points: 0, color: '#94a3b8' };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity" onClick={onClose}></div>
      
      <div className="bg-white w-full max-w-[1120px] rounded-3xl shadow-2xl relative z-10 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
        <div className="p-8 overflow-y-auto">
           {/* Header */}
           <div className="flex justify-between items-start border-b border-blue-50 pb-6 mb-8">
              <div>
                <h3 className="text-2xl font-bold text-blue-900 mb-2">{task?.project || 'Dự án không tên'}</h3>
                <p className="text-sm text-slate-500 flex items-center gap-2">
                  <Clock size={16} />
                  Deadline: {task?.deadline ? format(parseISO(task.deadline), 'dd/MM/yyyy') : 'Chưa cập nhật'}
                </p>
              </div>
              <div className="flex gap-2">
                <span className={cn("px-4 py-2 rounded-full text-slate-800 text-sm font-bold shadow-sm border border-slate-200", statusInfo.gradient)}>
                  {statusInfo.label}
                </span>
                <span className="px-4 py-2 rounded-full text-white text-sm font-bold shadow-sm" style={{ backgroundColor: kpiConfig.color }}>
                  {kpiConfig.label}
                </span>
              </div>
            </div>

            {/* Nội dung */}
            <div className="grid md:grid-cols-2 gap-8">
              <div className="space-y-4 min-w-0">
                <h4 className="text-base font-bold text-blue-900 flex items-center gap-2">
                  <FileText size={18} className="text-blue-500" />
                  Nội dung chi tiết
                </h4>
                <div className="bg-slate-50 p-6 rounded-2xl text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words overflow-hidden min-h-[150px]">
                  {task?.description || <span className="italic text-slate-400">Không có nội dung mô tả.</span>}
                </div>
              </div>

              <div className="space-y-6">
                <div className="space-y-4">
                  <h4 className="text-base font-bold text-blue-900 flex items-center gap-2">
                    <Paperclip size={18} className="text-blue-500" />
                    File đính kèm
                  </h4>
                  <div className="bg-slate-50 p-6 rounded-2xl min-h-[80px]">
                    <ExpandableFiles files={task?.files || []} />
                  </div>
                </div>

                <div className="space-y-4">
                  <h4 className="text-base font-bold text-blue-900 flex items-center gap-2">
                    <AlertCircle size={18} className="text-blue-500" />
                    Ghi chú & KPI
                  </h4>
                  <div className="bg-slate-50 p-6 rounded-2xl space-y-4">
                    <div>
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">KPI Points</span>
                      <p className="text-lg font-bold text-blue-900">{kpiConfig.points} điểm</p>
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Ghi chú</span>
                      <p className="text-sm text-slate-700 italic">{cleanNote || 'Không có ghi chú'}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Các nút chức năng */}
            <div className="pt-6 border-t border-blue-50 flex mt-8 gap-4">
              <button onClick={onClose} className="px-6 py-3 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 transition-all mr-auto">
                Đóng
              </button>
              
              <button 
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('TRIGGER_EDIT', { detail: task }));
                  onClose();
                }}
                className="bg-blue-100 text-blue-700 px-6 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-blue-200 transition-colors shadow-sm active:scale-95"
              >
                <Edit size={18} /> Chỉnh sửa
              </button>
              
              <button 
                onClick={() => {
                  onDelete(task.id);
                  onClose();
                }}
                className="bg-red-500 text-white px-6 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-red-600 transition-colors shadow-lg shadow-red-200 active:scale-95"
              >
                <Trash2 size={18} /> Xóa
              </button>
            </div>
        </div>
      </div>
    </div>
  );
}
