import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Folder, FolderPlus, File, FileText, FileImage, FileVideo, FileAudio,
  FileArchive, FileCode, Upload, Search, ChevronRight, MoreVertical,
  Trash2, Pencil, Lock, Link2, Copy, X, LayoutGrid, List,
  LogOut, RefreshCw, Globe, Check, AlertTriangle, Zap,
  ArrowUp, ArrowDown, Loader2, ExternalLink, Home,
  CheckSquare, Square, Info, FolderInput, ChevronDown,
} from "lucide-react";

/* ============================================================
   Gofile Manager — fast in-browser client for the Gofile API
   ============================================================ */

const API_BASE = "https://api.gofile.io";

/* ---------------- design tokens ---------------- */
const T = {
  bg: "#0A0D12",
  bgSoft: "#0D1117",
  panel: "#11151C",
  panel2: "#161B24",
  border: "#212835",
  borderSoft: "#1A2029",
  text: "#ECEFF3",
  textDim: "#8B95A5",
  textFaint: "#576073",
  accent: "#2DE8C4",
  accentDim: "#1B8F79",
  accentSoft: "rgba(45,232,196,0.12)",
  danger: "#FF6B5E",
  dangerSoft: "rgba(255,107,94,0.14)",
  warn: "#F2B84B",
  warnSoft: "rgba(242,184,75,0.14)",
  fontDisplay: "'Space Grotesk', sans-serif",
  fontBody: "'Inter', sans-serif",
  fontMono: "'JetBrains Mono', monospace",
};

/* ---------------- helpers ---------------- */
function cx(...xs) {
  return xs.filter(Boolean).join(" ");
}

function fmtBytes(n) {
  if (n === null || n === undefined || isNaN(n)) return "—";
  if (n === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const v = n / Math.pow(1024, i);
  return `${v.toFixed(i === 0 ? 0 : v < 10 ? 2 : 1)} ${units[i]}`;
}

function fmtDate(ts) {
  if (!ts) return "—";
  const ms = ts > 2e10 ? ts : ts * 1000;
  const d = new Date(ms);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

async function sha256Hex(str) {
  const enc = new TextEncoder().encode(str);
  const buf = await crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function errMessage(e) {
  if (!e) return "不明なエラーが発生しました";
  if (e.isNetwork) return "ネットワークエラーが発生しました（CORS制限または通信環境が原因の可能性があります）。トークンを確認して再試行してください。";
  if (e.message === "BAD_RESPONSE") return "サーバーから不正な応答が返されました。";
  if (typeof e.message === "string" && e.message) return `APIエラー: ${e.message}`;
  return "不明なエラーが発生しました";
}

function iconForItem(item) {
  if (item.type === "folder") return { Icon: Folder, color: T.accent };
  const mt = (item.mimetype || "").toLowerCase();
  const name = (item.name || "").toLowerCase();
  if (mt.startsWith("image/")) return { Icon: FileImage, color: "#8FD3FF" };
  if (mt.startsWith("video/")) return { Icon: FileVideo, color: "#C9A2FF" };
  if (mt.startsWith("audio/")) return { Icon: FileAudio, color: "#FFB3D1" };
  if (mt.includes("zip") || mt.includes("rar") || mt.includes("7z") || mt.includes("tar") || /\.(zip|rar|7z|tar|gz)$/.test(name))
    return { Icon: FileArchive, color: T.warn };
  if (mt.includes("text") || /\.(txt|md|csv|log)$/.test(name)) return { Icon: FileText, color: T.textDim };
  if (mt.includes("javascript") || mt.includes("json") || mt.includes("html") || mt.includes("css") || /\.(js|ts|jsx|tsx|py|go|rs|java|c|cpp|json|html|css)$/.test(name))
    return { Icon: FileCode, color: "#9CD68A" };
  return { Icon: File, color: T.textDim };
}

function previewKind(item) {
  const mt = (item.mimetype || "").toLowerCase();
  if (mt.startsWith("image/")) return "image";
  if (mt.startsWith("video/")) return "video";
  if (mt.startsWith("audio/")) return "audio";
  return "none";
}

/* ---------------- API layer ---------------- */
async function api(path, { method = "GET", token, params, body } = {}) {
  const url = new URL(API_BASE + path);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
    });
  }
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let fetchBody;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    fetchBody = JSON.stringify(body);
  }
  const t0 = performance.now();
  let res;
  try {
    res = await fetch(url.toString(), { method, headers, body: fetchBody });
  } catch (e) {
    const err = new Error("NETWORK");
    err.isNetwork = true;
    throw err;
  }
  const elapsed = Math.round(performance.now() - t0);
  let json;
  try {
    json = await res.json();
  } catch (e) {
    throw new Error("BAD_RESPONSE");
  }
  if (json.status !== "ok") {
    const err = new Error(json.status || `HTTP_${res.status}`);
    err.payload = json;
    throw err;
  }
  return { data: json.data, elapsed };
}

function uploadFile(file, { server, folderId, token, onProgress }) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", file, file.name);
    if (folderId) form.append("folderId", folderId);
    if (token) form.append("token", token);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `https://${server}.gofile.io/contents/uploadfile`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText);
        if (json.status === "ok") resolve(json.data);
        else reject(new Error(json.status || "UPLOAD_ERROR"));
      } catch (e) {
        reject(new Error("BAD_RESPONSE"));
      }
    };
    xhr.onerror = () => {
      const err = new Error("NETWORK");
      err.isNetwork = true;
      reject(err);
    };
    xhr.send(form);
  });
}

/* ============================================================
   Small UI primitives
   ============================================================ */

function IconBtn({ icon: Icon, onClick, title, danger, accent, size = 16, disabled }) {
  const [hover, setHover] = useState(false);
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="flex items-center justify-center rounded-md transition-colors"
      style={{
        width: 30,
        height: 30,
        background: hover ? (danger ? T.dangerSoft : accent ? T.accentSoft : T.panel2) : "transparent",
        color: disabled ? T.textFaint : danger ? T.danger : accent ? T.accent : T.textDim,
        border: "none",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Icon size={size} />
    </button>
  );
}

function Btn({ children, onClick, variant = "ghost", icon: Icon, disabled, type = "button", full }) {
  const styles = {
    primary: { background: T.accent, color: "#06231D", border: "1px solid " + T.accent },
    ghost: { background: T.panel2, color: T.text, border: "1px solid " + T.border },
    danger: { background: T.dangerSoft, color: T.danger, border: "1px solid rgba(255,107,94,0.35)" },
    plain: { background: "transparent", color: T.textDim, border: "1px solid transparent" },
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cx("flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium px-3 py-2 transition-opacity", full && "w-full")}
      style={{ ...styles[variant], fontFamily: T.fontBody, opacity: disabled ? 0.5 : 1, cursor: disabled ? "not-allowed" : "pointer" }}
    >
      {Icon && <Icon size={15} />}
      {children}
    </button>
  );
}

function Switch({ checked, onChange, label }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2"
      style={{ background: "transparent", border: "none", cursor: "pointer" }}
    >
      <span
        className="relative inline-block rounded-full transition-colors"
        style={{ width: 36, height: 20, background: checked ? T.accent : T.panel2, border: "1px solid " + (checked ? T.accent : T.border) }}
      >
        <span
          className="absolute rounded-full transition-all"
          style={{ width: 14, height: 14, top: 2, left: checked ? 18 : 2, background: checked ? "#06231D" : T.textDim }}
        />
      </span>
      {label && <span style={{ color: T.textDim, fontSize: 13 }}>{label}</span>}
    </button>
  );
}

function Modal({ title, onClose, children, width = 420 }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 flex items-center justify-center z-50"
      style={{ background: "rgba(5,7,10,0.6)", backdropFilter: "blur(2px)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="rounded-xl flex flex-col"
        style={{ width, maxWidth: "92vw", maxHeight: "85vh", background: T.panel, border: "1px solid " + T.border, boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}
      >
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid " + T.borderSoft }}>
          <span style={{ fontFamily: T.fontDisplay, fontWeight: 600, color: T.text, fontSize: 15 }}>{title}</span>
          <IconBtn icon={X} onClick={onClose} title="閉じる" />
        </div>
        <div className="p-4 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

function TextField({ value, onChange, placeholder, type = "text", autoFocus, onEnter }) {
  return (
    <input
      autoFocus={autoFocus}
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && onEnter && onEnter()}
      className="w-full rounded-lg px-3 py-2 text-sm outline-none"
      style={{ background: T.bgSoft, border: "1px solid " + T.border, color: T.text, fontFamily: T.fontMono }}
    />
  );
}

/* ============================================================
   Toast system
   ============================================================ */
function ToastStack({ toasts, remove }) {
  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2" style={{ width: 320 }}>
      {toasts.map((t) => (
        <div
          key={t.id}
          className="rounded-lg px-3 py-2.5 flex items-start gap-2 text-sm"
          style={{
            background: T.panel2,
            border: "1px solid " + (t.kind === "error" ? "rgba(255,107,94,0.4)" : t.kind === "success" ? "rgba(45,232,196,0.4)" : T.border),
            color: T.text,
            boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
          }}
        >
          {t.kind === "error" ? (
            <AlertTriangle size={15} style={{ color: T.danger, marginTop: 1, flexShrink: 0 }} />
          ) : t.kind === "success" ? (
            <Check size={15} style={{ color: T.accent, marginTop: 1, flexShrink: 0 }} />
          ) : (
            <Info size={15} style={{ color: T.textDim, marginTop: 1, flexShrink: 0 }} />
          )}
          <span className="flex-1" style={{ lineHeight: 1.4 }}>{t.message}</span>
          <button onClick={() => remove(t.id)} style={{ background: "transparent", border: "none", color: T.textFaint, cursor: "pointer" }}>
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

/* ============================================================
   Connect screen
   ============================================================ */
function ConnectScreen({ onConnect, connecting, connectError }) {
  const [token, setToken] = useState("");
  return (
    <div className="w-full h-full flex items-center justify-center" style={{ background: T.bg }}>
      <div className="absolute inset-0 overflow-hidden pointer-events-none" style={{ opacity: 0.5 }}>
        <div style={{ position: "absolute", top: "-10%", left: "50%", transform: "translateX(-50%)", width: 700, height: 700, borderRadius: "50%", background: "radial-gradient(circle, rgba(45,232,196,0.08) 0%, rgba(45,232,196,0) 70%)" }} />
      </div>
      <div className="relative rounded-2xl p-8" style={{ width: 420, maxWidth: "90vw", background: T.panel, border: "1px solid " + T.border, boxShadow: "0 30px 80px rgba(0,0,0,0.45)" }}>
        <div className="flex items-center gap-2 mb-1">
          <div className="flex items-center justify-center rounded-lg" style={{ width: 32, height: 32, background: T.accentSoft }}>
            <Zap size={17} style={{ color: T.accent }} />
          </div>
          <span style={{ fontFamily: T.fontMono, fontSize: 11, color: T.textFaint, letterSpacing: 1 }}>GOFILE://CLIENT</span>
        </div>
        <h1 style={{ fontFamily: T.fontDisplay, fontSize: 26, fontWeight: 700, color: T.text, marginTop: 8 }}>
          Fast file manager
        </h1>
        <p style={{ color: T.textDim, fontSize: 13.5, marginTop: 6, lineHeight: 1.6 }}>
          Gofile API トークンを入力して、アカウント内のファイルとフォルダをブラウザから直接、高速に管理します。
        </p>

        <div className="mt-6">
          <label style={{ fontSize: 11, color: T.textFaint, fontFamily: T.fontMono, letterSpacing: 0.5 }}>API TOKEN</label>
          <div className="mt-1.5">
            <TextField value={token} onChange={setToken} placeholder="例: AbCd1234EfGh..." type="password" autoFocus onEnter={() => token.trim() && onConnect(token.trim())} />
          </div>
        </div>

        {connectError && (
          <div className="mt-3 rounded-lg px-3 py-2 text-xs flex items-start gap-2" style={{ background: T.dangerSoft, color: T.danger, lineHeight: 1.5 }}>
            <AlertTriangle size={13} style={{ marginTop: 1, flexShrink: 0 }} />
            <span>{connectError}</span>
          </div>
        )}

        <div className="mt-5">
          <Btn variant="primary" icon={connecting ? Loader2 : Zap} full disabled={connecting || !token.trim()} onClick={() => onConnect(token.trim())}>
            {connecting ? "接続中…" : "接続する"}
          </Btn>
        </div>

        <div className="mt-5 pt-4 flex items-start gap-2" style={{ borderTop: "1px solid " + T.borderSoft }}>
          <Info size={13} style={{ color: T.textFaint, marginTop: 2, flexShrink: 0 }} />
          <p style={{ fontSize: 11.5, color: T.textFaint, lineHeight: 1.6 }}>
            トークンは<a href="https://gofile.io/api" target="_blank" rel="noreferrer" style={{ color: T.accent }}>gofile.ioにログイン後のプロフィールページ</a>で確認できます。トークンはこのセッションのメモリ内にのみ保持され、保存・送信先はGofileの公式APIのみです。リロードすると再入力が必要です。
          </p>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Upload tray
   ============================================================ */
function UploadTray({ uploads, onClear, collapsed, setCollapsed }) {
  if (uploads.length === 0) return null;
  const active = uploads.filter((u) => u.status === "uploading" || u.status === "queued").length;
  const done = uploads.filter((u) => u.status === "done").length;
  const errored = uploads.filter((u) => u.status === "error").length;
  return (
    <div className="fixed bottom-4 right-4 z-40 rounded-xl overflow-hidden" style={{ width: 320, background: T.panel, border: "1px solid " + T.border, boxShadow: "0 16px 50px rgba(0,0,0,0.45)" }}>
      <div className="flex items-center justify-between px-3 py-2.5 cursor-pointer" style={{ borderBottom: collapsed ? "none" : "1px solid " + T.borderSoft }} onClick={() => setCollapsed(!collapsed)}>
        <div className="flex items-center gap-2">
          {active > 0 ? <Loader2 size={14} className="animate-spin" style={{ color: T.accent }} /> : <Check size={14} style={{ color: T.accent }} />}
          <span style={{ fontSize: 13, color: T.text, fontWeight: 500 }}>
            {active > 0 ? `アップロード中 (${active})` : `完了 ${done}件${errored ? ` / 失敗 ${errored}件` : ""}`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <ChevronDown size={14} style={{ color: T.textFaint, transform: collapsed ? "rotate(-90deg)" : "none", transition: "transform 0.15s" }} />
          {active === 0 && (
            <button onClick={(e) => { e.stopPropagation(); onClear(); }} style={{ background: "transparent", border: "none", color: T.textFaint, cursor: "pointer", padding: 2 }}>
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      {!collapsed && (
        <div className="max-h-64 overflow-y-auto p-2 flex flex-col gap-1.5">
          {uploads.map((u) => (
            <div key={u.id} className="rounded-lg px-2.5 py-2" style={{ background: T.panel2 }}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate" style={{ fontSize: 12, color: T.text, fontFamily: T.fontMono }}>{u.name}</span>
                <span style={{ fontSize: 10.5, color: u.status === "error" ? T.danger : T.textFaint, flexShrink: 0 }}>
                  {u.status === "done" ? "完了" : u.status === "error" ? "失敗" : `${Math.round((u.progress || 0) * 100)}%`}
                </span>
              </div>
              <div className="mt-1.5 rounded-full overflow-hidden" style={{ height: 3, background: T.border }}>
                <div
                  style={{
                    height: "100%",
                    width: `${u.status === "done" ? 100 : Math.round((u.progress || 0) * 100)}%`,
                    background: u.status === "error" ? T.danger : T.accent,
                    transition: "width 0.15s ease",
                  }}
                />
              </div>
              {u.status === "error" && <div style={{ fontSize: 10.5, color: T.danger, marginTop: 3 }}>{u.error}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================
   Row menu (kebab dropdown)
   ============================================================ */
function RowMenu({ open, onClose, anchorRef, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target) && anchorRef.current && !anchorRef.current.contains(e.target)) onClose();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, onClose, anchorRef]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      className="absolute right-0 top-8 z-30 rounded-lg overflow-hidden py-1"
      style={{ width: 190, background: T.panel2, border: "1px solid " + T.border, boxShadow: "0 12px 30px rgba(0,0,0,0.4)" }}
    >
      {children}
    </div>
  );
}

function MenuItem({ icon: Icon, label, onClick, danger }) {
  const [hover, setHover] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="w-full flex items-center gap-2 px-3 py-2 text-left"
      style={{ background: hover ? (danger ? T.dangerSoft : T.bgSoft) : "transparent", color: danger ? T.danger : T.text, border: "none", cursor: "pointer", fontSize: 12.5 }}
    >
      <Icon size={13.5} />
      {label}
    </button>
  );
}

/* ============================================================
   Main App
   ============================================================ */
export default function GofileManager() {
  const [token, setToken] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState(null);
  const [account, setAccount] = useState(null);

  const [breadcrumb, setBreadcrumb] = useState([]); // [{id,name}]
  const [folderData, setFolderData] = useState(null);
  const [folderLoading, setFolderLoading] = useState(false);
  const [folderError, setFolderError] = useState(null);

  const [servers, setServers] = useState([]);
  const [zone, setZone] = useState("");

  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("list");
  const [sortKey, setSortKey] = useState("type");
  const [sortDir, setSortDir] = useState("asc");

  const [selected, setSelected] = useState(new Set());
  const [detailId, setDetailId] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);

  const [isDragging, setIsDragging] = useState(false);
  const [uploads, setUploads] = useState([]);
  const [uploadsCollapsed, setUploadsCollapsed] = useState(false);

  const [modal, setModal] = useState(null); // {type:'createFolder'|'moveCopy'|'password'|'confirmDelete', ...}
  const [toasts, setToasts] = useState([]);
  const [latency, setLatency] = useState(null);

  const fileInputRef = useRef(null);
  const tokenRef = useRef(null);
  const currentFolderIdRef = useRef(null);
  const serversRef = useRef([]);

  useEffect(() => { tokenRef.current = token; }, [token]);
  useEffect(() => { currentFolderIdRef.current = breadcrumb.length ? breadcrumb[breadcrumb.length - 1].id : null; }, [breadcrumb]);
  useEffect(() => { serversRef.current = servers; }, [servers]);

  const pushToast = useCallback((message, kind = "info") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((p) => [...p, { id, message, kind }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 4500);
  }, []);
  const removeToast = useCallback((id) => setToasts((p) => p.filter((t) => t.id !== id)), []);

  /* ---------- connect ---------- */
  const handleConnect = useCallback(async (tok) => {
    setConnecting(true);
    setConnectError(null);
    try {
      const { data: idData, elapsed: e1 } = await api("/accounts/getid", { token: tok });
      const accountId = idData?.id;
      if (!accountId) throw new Error("ACCOUNT_ID_MISSING");
      const { data: accData, elapsed: e2 } = await api(`/accounts/${accountId}`, { token: tok });
      const rootId = accData?.rootFolder;
      if (!rootId) throw new Error("ROOT_FOLDER_MISSING");

      setLatency(Math.round((e1 + e2) / 2));
      setAccount({ id: accountId, ...accData });
      setToken(tok);
      setBreadcrumb([{ id: rootId, name: "Root" }]);

      // fetch servers (fire and forget)
      api("/servers", { params: { zone: zone || undefined } })
        .then(({ data }) => setServers((data?.servers || []).map((s) => s.name).filter(Boolean)))
        .catch(() => setServers([]));
    } catch (e) {
      setConnectError(errMessage(e));
    } finally {
      setConnecting(false);
    }
  }, [zone]);

  const handleDisconnect = useCallback(() => {
    setToken(null);
    setAccount(null);
    setBreadcrumb([]);
    setFolderData(null);
    setSelected(new Set());
    setDetailId(null);
    setUploads([]);
    pushToast("接続を解除しました", "info");
  }, [pushToast]);

  /* ---------- folder loading ---------- */
  const loadFolder = useCallback(async (folderId) => {
    if (!tokenRef.current || !folderId) return;
    setFolderLoading(true);
    setFolderError(null);
    try {
      const { data, elapsed } = await api(`/contents/${folderId}`, { token: tokenRef.current, params: { cache: "true" } });
      setLatency(elapsed);
      setFolderData(data);
      setSelected(new Set());
    } catch (e) {
      setFolderError(errMessage(e));
    } finally {
      setFolderLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token && breadcrumb.length) loadFolder(breadcrumb[breadcrumb.length - 1].id);
  }, [token, breadcrumb.length ? breadcrumb[breadcrumb.length - 1].id : null]); // eslint-disable-line

  const refreshCurrent = useCallback(() => {
    if (currentFolderIdRef.current) loadFolder(currentFolderIdRef.current);
  }, [loadFolder]);

  const openFolder = useCallback((item) => {
    setBreadcrumb((p) => [...p, { id: item.id, name: item.name }]);
    setSearch("");
  }, []);

  const goToBreadcrumb = useCallback((index) => {
    setBreadcrumb((p) => p.slice(0, index + 1));
    setSearch("");
  }, []);

  const goRoot = useCallback(() => {
    setBreadcrumb((p) => (p.length ? [p[0]] : p));
    setSearch("");
  }, []);

  /* ---------- derived list ---------- */
  const items = useMemo(() => {
    if (!folderData?.children) return [];
    let list = Object.values(folderData.children);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((it) => (it.name || "").toLowerCase().includes(q));
    }
    list = [...list].sort((a, b) => {
      let r = 0;
      if (sortKey === "type") {
        if (a.type !== b.type) r = a.type === "folder" ? -1 : 1;
        else r = (a.name || "").localeCompare(b.name || "");
      } else if (sortKey === "name") r = (a.name || "").localeCompare(b.name || "");
      else if (sortKey === "size") r = (a.size || 0) - (b.size || 0);
      else if (sortKey === "createTime") r = (a.createTime || 0) - (b.createTime || 0);
      return sortDir === "asc" ? r : -r;
    });
    return list;
  }, [folderData, search, sortKey, sortDir]);

  const detailItem = useMemo(() => items.find((i) => i.id === detailId) || (folderData?.children ? folderData.children[detailId] : null), [items, detailId, folderData]);

  /* ---------- mutations ---------- */
  const mergeItem = useCallback((item) => {
    setFolderData((prev) => (prev ? { ...prev, children: { ...(prev.children || {}), [item.id]: { ...(prev.children?.[item.id] || {}), ...item } } } : prev));
  }, []);

  const removeItemsLocal = useCallback((ids) => {
    setFolderData((prev) => {
      if (!prev) return prev;
      const children = { ...(prev.children || {}) };
      ids.forEach((id) => delete children[id]);
      return { ...prev, children };
    });
  }, []);

  const handleCreateFolder = useCallback(async (name) => {
    if (!name.trim() || !currentFolderIdRef.current) return;
    try {
      const { data } = await api("/contents/createFolder", { method: "POST", token: tokenRef.current, body: { parentFolderId: currentFolderIdRef.current, folderName: name.trim() } });
      mergeItem({ id: data.id || data.folderId, type: "folder", name: data.name || name.trim(), createTime: Math.floor(Date.now() / 1000), childrenCount: 0 });
      pushToast(`フォルダ「${name.trim()}」を作成しました`, "success");
      setModal(null);
    } catch (e) {
      pushToast(errMessage(e), "error");
    }
  }, [mergeItem, pushToast]);

  const handleRename = useCallback(async (item, newName) => {
    if (!newName.trim() || newName === item.name) return;
    try {
      await api(`/contents/${item.id}/update`, { method: "PUT", token: tokenRef.current, body: { attribute: "name", attributeValue: newName.trim() } });
      mergeItem({ id: item.id, name: newName.trim() });
      pushToast("名前を変更しました", "success");
    } catch (e) {
      pushToast(errMessage(e), "error");
    }
  }, [mergeItem, pushToast]);

  const handleTogglePublic = useCallback(async (item) => {
    const next = !item.public;
    try {
      await api(`/contents/${item.id}/update`, { method: "PUT", token: tokenRef.current, body: { attribute: "public", attributeValue: next } });
      mergeItem({ id: item.id, public: next });
      pushToast(next ? "公開に設定しました" : "非公開に設定しました", "success");
    } catch (e) {
      pushToast(errMessage(e), "error");
    }
  }, [mergeItem, pushToast]);

  const handleSetPassword = useCallback(async (item, password) => {
    try {
      const hashed = password ? await sha256Hex(password) : "";
      await api(`/contents/${item.id}/update`, { method: "PUT", token: tokenRef.current, body: { attribute: "password", attributeValue: hashed } });
      mergeItem({ id: item.id, hasPassword: !!password });
      pushToast(password ? "パスワードを設定しました" : "パスワードを削除しました", "success");
      setModal(null);
    } catch (e) {
      pushToast(errMessage(e), "error");
    }
  }, [mergeItem, pushToast]);

  const handleDeleteIds = useCallback(async (ids) => {
    try {
      await api("/contents", { method: "DELETE", token: tokenRef.current, body: { contentsId: ids.join(",") } });
      removeItemsLocal(ids);
      setSelected(new Set());
      if (ids.includes(detailId)) setDetailId(null);
      pushToast(`${ids.length}件削除しました`, "success");
      setModal(null);
    } catch (e) {
      pushToast(errMessage(e), "error");
    }
  }, [removeItemsLocal, detailId, pushToast]);

  const handleMoveCopy = useCallback(async (ids, destFolderId, mode) => {
    if (!destFolderId) return;
    try {
      if (mode === "move") {
        await api("/contents/move", { method: "PUT", token: tokenRef.current, body: { contentsId: ids.join(","), folderId: destFolderId } });
        removeItemsLocal(ids);
        setSelected(new Set());
        pushToast(`${ids.length}件を移動しました`, "success");
      } else {
        await api("/contents/copy", { method: "POST", token: tokenRef.current, body: { contentsId: ids.join(","), folderId: destFolderId } });
        pushToast(`${ids.length}件をコピーしました`, "success");
        refreshCurrent();
      }
      setModal(null);
    } catch (e) {
      pushToast(errMessage(e), "error");
    }
  }, [removeItemsLocal, pushToast, refreshCurrent]);

  const handleCreateDirectLink = useCallback(async (item) => {
    try {
      const { data } = await api(`/contents/${item.id}/directlinks`, { method: "POST", token: tokenRef.current, body: {} });
      const link = data?.directLink || (Array.isArray(data) ? data[0]?.directLink : null);
      mergeItem({ id: item.id, _directLink: link });
      pushToast("ダイレクトリンクを作成しました", "success");
    } catch (e) {
      pushToast(errMessage(e), "error");
    }
  }, [mergeItem, pushToast]);

  /* ---------- uploads ---------- */
  const normalizeUploadedItem = useCallback((data, file) => {
    if (!data) return null;
    return {
      id: data.fileId || data.id || data.code,
      type: "file",
      name: data.fileName || data.name || file.name,
      size: data.size ?? file.size,
      mimetype: data.mimetype || file.type || "application/octet-stream",
      createTime: Math.floor(Date.now() / 1000),
      code: data.code,
      link: data.directLink || data.link,
      downloadPage: data.downloadPage,
      md5: data.md5,
      public: !!data.public,
    };
  }, []);

  const runUploads = useCallback((fileList) => {
    const folderId = currentFolderIdRef.current;
    if (!folderId) return;
    const list = Array.from(fileList);
    if (!list.length) return;
    const srvs = serversRef.current.length ? serversRef.current : ["store1"];
    const entries = list.map((f, i) => ({ id: `u_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`, file: f, name: f.name, progress: 0, status: "queued" }));
    setUploads((p) => [...p, ...entries]);
    setUploadsCollapsed(false);

    const CONCURRENCY = 3;
    let ptr = 0, active = 0, srvIdx = 0;
    const next = () => {
      if (ptr >= entries.length) return;
      while (active < CONCURRENCY && ptr < entries.length) {
        const entry = entries[ptr++];
        active++;
        const server = srvs[srvIdx % srvs.length]; srvIdx++;
        setUploads((p) => p.map((u) => (u.id === entry.id ? { ...u, status: "uploading" } : u)));
        uploadFile(entry.file, {
          server,
          folderId,
          token: tokenRef.current,
          onProgress: (prog) => setUploads((p) => p.map((u) => (u.id === entry.id ? { ...u, progress: prog } : u))),
        })
          .then((data) => {
            setUploads((p) => p.map((u) => (u.id === entry.id ? { ...u, status: "done", progress: 1 } : u)));
            const item = normalizeUploadedItem(data, entry.file);
            if (item && item.id && currentFolderIdRef.current === folderId) mergeItem(item);
          })
          .catch((err) => {
            setUploads((p) => p.map((u) => (u.id === entry.id ? { ...u, status: "error", error: errMessage(err) } : u)));
          })
          .finally(() => {
            active--;
            next();
          });
      }
    };
    next();
  }, [mergeItem, normalizeUploadedItem]);

  const onDrop = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) runUploads(e.dataTransfer.files);
  }, [runUploads]);

  /* ---------- selection helpers ---------- */
  const toggleSelect = useCallback((id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const toggleSort = useCallback((key) => {
    setSortKey((prevKey) => {
      if (prevKey === key) { setSortDir((d) => (d === "asc" ? "desc" : "asc")); return key; }
      setSortDir("asc");
      return key;
    });
  }, []);

  /* ---------- not connected ---------- */
  if (!token) {
    return (
      <div style={{ width: "100%", height: "100vh", minHeight: 600, fontFamily: T.fontBody }}>
        <GlobalStyle />
        <ConnectScreen onConnect={handleConnect} connecting={connecting} connectError={connectError} />
      </div>
    );
  }

  const storageUsed = account?.statsCurrent?.storage ?? account?.totalSize;
  const fileCount = account?.statsCurrent?.fileCount ?? account?.filesCount;
  const folderCount = account?.statsCurrent?.folderCount ?? account?.foldersCount;

  return (
    <div style={{ width: "100%", height: "100vh", minHeight: 600, display: "flex", fontFamily: T.fontBody, background: T.bg, color: T.text, overflow: "hidden" }}>
      <GlobalStyle />
      <ToastStack toasts={toasts} remove={removeToast} />

      {/* ---------------- Sidebar ---------------- */}
      <div className="hidden md:flex flex-col" style={{ width: 230, background: T.bgSoft, borderRight: "1px solid " + T.borderSoft, flexShrink: 0 }}>
        <div className="px-4 py-4 flex items-center gap-2" style={{ borderBottom: "1px solid " + T.borderSoft }}>
          <div className="flex items-center justify-center rounded-lg" style={{ width: 28, height: 28, background: T.accentSoft }}>
            <Zap size={15} style={{ color: T.accent }} />
          </div>
          <span style={{ fontFamily: T.fontDisplay, fontWeight: 700, fontSize: 15 }}>Gofile Manager</span>
        </div>

        <div className="px-4 py-3" style={{ borderBottom: "1px solid " + T.borderSoft }}>
          <div className="truncate" style={{ fontSize: 12.5, color: T.text, fontWeight: 500 }}>{account?.email || "ゲストアカウント"}</div>
          <div style={{ fontSize: 11, color: T.textFaint, marginTop: 2, fontFamily: T.fontMono }}>{account?.tier ? account.tier.toUpperCase() : "—"}</div>
          {storageUsed !== undefined && (
            <div className="mt-2.5">
              <div className="flex items-center justify-between" style={{ fontSize: 10.5, color: T.textFaint }}>
                <span>使用容量</span>
                <span style={{ fontFamily: T.fontMono }}>{fmtBytes(storageUsed)}</span>
              </div>
            </div>
          )}
          <div className="flex items-center gap-3 mt-2.5" style={{ fontSize: 10.5, color: T.textFaint }}>
            {fileCount !== undefined && <span>ファイル {fileCount}</span>}
            {folderCount !== undefined && <span>フォルダ {folderCount}</span>}
          </div>
        </div>

        <button
          onClick={goRoot}
          className="mx-3 mt-3 flex items-center gap-2 rounded-lg px-2.5 py-2"
          style={{ background: breadcrumb.length === 1 ? T.accentSoft : "transparent", color: breadcrumb.length === 1 ? T.accent : T.textDim, border: "none", cursor: "pointer", fontSize: 13 }}
        >
          <Home size={14} />
          ルートフォルダ
        </button>

        <div className="flex-1" />

        <div className="px-3 pb-3 flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5 px-1" style={{ fontSize: 10.5, color: T.textFaint, fontFamily: T.fontMono }}>
            <span className="relative flex" style={{ width: 6, height: 6 }}>
              <span className="absolute rounded-full animate-ping" style={{ width: 6, height: 6, background: T.accent, opacity: 0.6 }} />
              <span className="absolute rounded-full" style={{ width: 6, height: 6, background: T.accent }} />
            </span>
            {latency !== null ? `${latency}ms` : "—"} ・ {servers.length || 1} servers
          </div>
          <Btn variant="ghost" icon={LogOut} onClick={handleDisconnect}>切断</Btn>
        </div>
      </div>

      {/* ---------------- Main ---------------- */}
      <div
        className="flex-1 flex flex-col relative"
        style={{ minWidth: 0 }}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setIsDragging(false); }}
        onDrop={onDrop}
      >
        {/* top bar */}
        <div className="flex items-center gap-2 px-4 py-3 flex-wrap" style={{ borderBottom: "1px solid " + T.borderSoft }}>
          <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto" style={{ fontFamily: T.fontMono, fontSize: 13 }}>
            {breadcrumb.map((b, i) => (
              <React.Fragment key={b.id}>
                {i > 0 && <ChevronRight size={13} style={{ color: T.textFaint, flexShrink: 0 }} />}
                <button
                  onClick={() => goToBreadcrumb(i)}
                  className="truncate"
                  style={{ background: "transparent", border: "none", cursor: "pointer", color: i === breadcrumb.length - 1 ? T.text : T.textDim, fontWeight: i === breadcrumb.length - 1 ? 600 : 400, maxWidth: 160, padding: "2px 4px", borderRadius: 4 }}
                >
                  {b.name}
                </button>
              </React.Fragment>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <IconBtn icon={RefreshCw} onClick={refreshCurrent} title="更新" />
            <IconBtn icon={viewMode === "list" ? LayoutGrid : List} onClick={() => setViewMode((v) => (v === "list" ? "grid" : "list"))} title="表示切替" />
            <Btn icon={FolderPlus} onClick={() => setModal({ type: "createFolder" })}>新規フォルダ</Btn>
            <Btn variant="primary" icon={Upload} onClick={() => fileInputRef.current?.click()}>アップロード</Btn>
            <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) runUploads(e.target.files); e.target.value = ""; }} />
          </div>
        </div>

        {/* search + sort row / selection bar */}
        <div className="flex items-center gap-2 px-4 py-2" style={{ borderBottom: "1px solid " + T.borderSoft, background: T.bgSoft }}>
          {selected.size > 0 ? (
            <div className="flex items-center gap-2 w-full">
              <span style={{ fontSize: 12.5, color: T.accent, fontWeight: 500 }}>{selected.size}件選択中</span>
              <div className="flex-1" />
              <Btn icon={FolderInput} onClick={() => setModal({ type: "moveCopy", ids: Array.from(selected), mode: "move" })}>移動</Btn>
              <Btn icon={Copy} onClick={() => setModal({ type: "moveCopy", ids: Array.from(selected), mode: "copy" })}>コピー</Btn>
              <Btn variant="danger" icon={Trash2} onClick={() => setModal({ type: "confirmDelete", ids: Array.from(selected) })}>削除</Btn>
              <IconBtn icon={X} onClick={() => setSelected(new Set())} title="選択解除" />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 rounded-lg px-2.5 flex-1 max-w-xs" style={{ background: T.panel2, border: "1px solid " + T.border, height: 32 }}>
                <Search size={13} style={{ color: T.textFaint }} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="このフォルダ内を検索"
                  className="flex-1 bg-transparent outline-none"
                  style={{ color: T.text, fontSize: 12.5, border: "none" }}
                />
                {search && <button onClick={() => setSearch("")} style={{ background: "transparent", border: "none", color: T.textFaint, cursor: "pointer" }}><X size={12} /></button>}
              </div>
              <div className="flex-1" />
              <span style={{ fontSize: 11, color: T.textFaint }}>{items.length}件</span>
            </>
          )}
        </div>

        {/* content */}
        <div className="flex-1 overflow-y-auto px-2 py-2 relative">
          {folderLoading && (
            <div className="flex items-center justify-center" style={{ height: 200, color: T.textFaint }}>
              <Loader2 size={20} className="animate-spin" />
            </div>
          )}

          {!folderLoading && folderError && (
            <div className="flex flex-col items-center justify-center text-center px-6" style={{ height: 240 }}>
              <AlertTriangle size={22} style={{ color: T.danger, marginBottom: 10 }} />
              <p style={{ color: T.text, fontSize: 13.5, maxWidth: 360, lineHeight: 1.6 }}>{folderError}</p>
              <div className="mt-3"><Btn icon={RefreshCw} onClick={refreshCurrent}>再試行</Btn></div>
            </div>
          )}

          {!folderLoading && !folderError && items.length === 0 && (
            <div className="flex flex-col items-center justify-center text-center px-6" style={{ height: 280 }}>
              <Folder size={28} style={{ color: T.textFaint, marginBottom: 10 }} />
              <p style={{ color: T.textDim, fontSize: 13.5 }}>{search ? "一致するファイルが見つかりません" : "このフォルダは空です"}</p>
              {!search && <p style={{ color: T.textFaint, fontSize: 12, marginTop: 4 }}>ファイルをここにドラッグ＆ドロップしてアップロード</p>}
            </div>
          )}

          {!folderLoading && !folderError && items.length > 0 && viewMode === "list" && (
            <table className="w-full" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ fontSize: 11, color: T.textFaint }}>
                  <th style={{ width: 36, textAlign: "left", padding: "6px 8px" }}></th>
                  <SortTh label="名前" k="name" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
                  <SortTh label="サイズ" k="size" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} align="right" />
                  <SortTh label="更新日" k="createTime" sortKey={sortKey} sortDir={sortDir} onClick={toggleSort} />
                  <th style={{ width: 70, textAlign: "center", padding: "6px 8px" }}>公開</th>
                  <th style={{ width: 40 }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    selected={selected.has(item.id)}
                    onToggleSelect={() => toggleSelect(item.id)}
                    onOpen={() => (item.type === "folder" ? openFolder(item) : setDetailId(item.id))}
                    menuOpen={openMenuId === item.id}
                    setMenuOpen={(v) => setOpenMenuId(v ? item.id : null)}
                    onRename={() => {
                      const n = window.prompt("新しい名前", item.name);
                      if (n && n.trim()) handleRename(item, n.trim());
                    }}
                    onTogglePublic={() => handleTogglePublic(item)}
                    onMove={() => setModal({ type: "moveCopy", ids: [item.id], mode: "move" })}
                    onCopy={() => setModal({ type: "moveCopy", ids: [item.id], mode: "copy" })}
                    onPassword={() => setModal({ type: "password", item })}
                    onDelete={() => setModal({ type: "confirmDelete", ids: [item.id] })}
                  />
                ))}
              </tbody>
            </table>
          )}

          {!folderLoading && !folderError && items.length > 0 && viewMode === "grid" && (
            <div className="grid gap-3 p-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" }}>
              {items.map((item) => {
                const { Icon, color } = iconForItem(item);
                return (
                  <div
                    key={item.id}
                    onClick={() => (item.type === "folder" ? openFolder(item) : setDetailId(item.id))}
                    className="flex flex-col items-center rounded-xl p-3 cursor-pointer relative group"
                    style={{ background: selected.has(item.id) ? T.accentSoft : T.panel, border: "1px solid " + (selected.has(item.id) ? "rgba(45,232,196,0.4)" : T.borderSoft) }}
                  >
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleSelect(item.id); }}
                      className="absolute top-1.5 left-1.5"
                      style={{ background: "transparent", border: "none", color: selected.has(item.id) ? T.accent : T.textFaint, cursor: "pointer" }}
                    >
                      {selected.has(item.id) ? <CheckSquare size={14} /> : <Square size={14} />}
                    </button>
                    <Icon size={32} style={{ color, marginTop: 6, marginBottom: 8 }} />
                    <span className="truncate w-full text-center" style={{ fontSize: 11.5, color: T.text }}>{item.name}</span>
                    <span style={{ fontSize: 10, color: T.textFaint, marginTop: 2 }}>{item.type === "folder" ? `${item.childrenCount ?? ""}項目` : fmtBytes(item.size)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* drag overlay */}
        {isDragging && (
          <div className="absolute inset-0 flex items-center justify-center z-20" style={{ background: "rgba(10,13,18,0.85)", border: "2px dashed " + T.accent, margin: 8, borderRadius: 16 }}>
            <div className="flex flex-col items-center">
              <Upload size={28} style={{ color: T.accent, marginBottom: 8 }} />
              <span style={{ color: T.text, fontSize: 14, fontWeight: 500 }}>ドロップしてアップロード</span>
            </div>
          </div>
        )}
      </div>

      {/* ---------------- Detail drawer ---------------- */}
      {detailItem && (
        <DetailDrawer
          item={detailItem}
          onClose={() => setDetailId(null)}
          onRename={(n) => handleRename(detailItem, n)}
          onTogglePublic={() => handleTogglePublic(detailItem)}
          onPassword={() => setModal({ type: "password", item: detailItem })}
          onMove={() => setModal({ type: "moveCopy", ids: [detailItem.id], mode: "move" })}
          onCopy={() => setModal({ type: "moveCopy", ids: [detailItem.id], mode: "copy" })}
          onDelete={() => setModal({ type: "confirmDelete", ids: [detailItem.id] })}
          onCreateDirectLink={() => handleCreateDirectLink(detailItem)}
          pushToast={pushToast}
        />
      )}

      <UploadTray uploads={uploads} onClear={() => setUploads([])} collapsed={uploadsCollapsed} setCollapsed={setUploadsCollapsed} />

      {/* ---------------- Modals ---------------- */}
      {modal?.type === "createFolder" && (
        <CreateFolderModal onClose={() => setModal(null)} onCreate={handleCreateFolder} />
      )}
      {modal?.type === "confirmDelete" && (
        <ConfirmDeleteModal count={modal.ids.length} onClose={() => setModal(null)} onConfirm={() => handleDeleteIds(modal.ids)} />
      )}
      {modal?.type === "password" && (
        <PasswordModal item={modal.item} onClose={() => setModal(null)} onSubmit={(pw) => handleSetPassword(modal.item, pw)} />
      )}
      {modal?.type === "moveCopy" && (
        <MoveCopyModal
          mode={modal.mode}
          count={modal.ids.length}
          breadcrumb={breadcrumb}
          onClose={() => setModal(null)}
          onConfirm={(destId) => handleMoveCopy(modal.ids, destId, modal.mode)}
        />
      )}
    </div>
  );
}

/* ============================================================
   Subcomponents
   ============================================================ */

function SortTh({ label, k, sortKey, sortDir, onClick, align = "left" }) {
  const active = sortKey === k;
  return (
    <th
      onClick={() => onClick(k)}
      style={{ textAlign: align, padding: "6px 8px", cursor: "pointer", userSelect: "none", color: active ? T.textDim : T.textFaint }}
    >
      <span className="inline-flex items-center gap-1" style={{ justifyContent: align === "right" ? "flex-end" : "flex-start" }}>
        {label}
        {active && (sortDir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </span>
    </th>
  );
}

function Row({ item, selected, onToggleSelect, onOpen, menuOpen, setMenuOpen, onRename, onTogglePublic, onMove, onCopy, onPassword, onDelete }) {
  const { Icon, color } = iconForItem(item);
  const anchorRef = useRef(null);
  const [hover, setHover] = useState(false);
  return (
    <tr
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ background: selected ? T.accentSoft : hover ? T.panel2 : "transparent", cursor: "pointer", transition: "background 0.1s" }}
    >
      <td style={{ padding: "7px 8px" }} onClick={(e) => { e.stopPropagation(); onToggleSelect(); }}>
        <span style={{ color: selected ? T.accent : T.textFaint }}>{selected ? <CheckSquare size={15} /> : <Square size={15} />}</span>
      </td>
      <td style={{ padding: "7px 8px" }} onClick={onOpen}>
        <div className="flex items-center gap-2 min-w-0">
          <Icon size={16} style={{ color, flexShrink: 0 }} />
          <span className="truncate" style={{ fontSize: 13, color: T.text }}>{item.name}</span>
          {item.hasPassword && <Lock size={11} style={{ color: T.textFaint, flexShrink: 0 }} />}
        </div>
      </td>
      <td style={{ padding: "7px 8px", textAlign: "right", fontSize: 12, color: T.textDim, fontFamily: T.fontMono }} onClick={onOpen}>
        {item.type === "folder" ? (item.childrenCount !== undefined ? `${item.childrenCount}項目` : "—") : fmtBytes(item.size)}
      </td>
      <td style={{ padding: "7px 8px", fontSize: 12, color: T.textFaint, fontFamily: T.fontMono }} onClick={onOpen}>{fmtDate(item.createTime)}</td>
      <td style={{ padding: "7px 8px", textAlign: "center" }} onClick={(e) => { e.stopPropagation(); onTogglePublic(); }}>
        <span
          className="inline-flex items-center justify-center rounded-full"
          style={{ width: 20, height: 20, background: item.public ? T.accentSoft : "transparent" }}
        >
          {item.public ? <Globe size={12} style={{ color: T.accent }} /> : <Lock size={12} style={{ color: T.textFaint }} />}
        </span>
      </td>
      <td style={{ padding: "7px 4px", position: "relative" }}>
        <div ref={anchorRef}>
          <IconBtn icon={MoreVertical} onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }} title="操作" />
        </div>
        <RowMenu open={menuOpen} onClose={() => setMenuOpen(false)} anchorRef={anchorRef}>
          <MenuItem icon={Pencil} label="名前を変更" onClick={() => { setMenuOpen(false); onRename(); }} />
          <MenuItem icon={FolderInput} label="移動" onClick={() => { setMenuOpen(false); onMove(); }} />
          <MenuItem icon={Copy} label="コピー" onClick={() => { setMenuOpen(false); onCopy(); }} />
          {item.type === "file" && <MenuItem icon={Lock} label="パスワード保護" onClick={() => { setMenuOpen(false); onPassword(); }} />}
          <MenuItem icon={item.public ? Lock : Globe} label={item.public ? "非公開にする" : "公開する"} onClick={() => { setMenuOpen(false); onTogglePublic(); }} />
          <div style={{ height: 1, background: T.border, margin: "4px 0" }} />
          <MenuItem icon={Trash2} label="削除" danger onClick={() => { setMenuOpen(false); onDelete(); }} />
        </RowMenu>
      </td>
    </tr>
  );
}

function DetailDrawer({ item, onClose, onRename, onTogglePublic, onPassword, onMove, onCopy, onDelete, onCreateDirectLink, pushToast }) {
  const { Icon, color } = iconForItem(item);
  const kind = previewKind(item);
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(item.name);
  useEffect(() => setNameDraft(item.name), [item.id, item.name]);

  const copy = (text, label) => {
    if (!text) { pushToast("リンクがまだありません", "error"); return; }
    navigator.clipboard?.writeText(text).then(() => pushToast(`${label}をコピーしました`, "success")).catch(() => pushToast("コピーに失敗しました", "error"));
  };

  return (
    <div className="flex flex-col" style={{ width: 320, flexShrink: 0, background: T.bgSoft, borderLeft: "1px solid " + T.borderSoft, overflowY: "auto" }}>
      <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid " + T.borderSoft }}>
        <span style={{ fontSize: 12, color: T.textFaint, fontFamily: T.fontMono }}>{item.type === "folder" ? "フォルダ" : "ファイル"}</span>
        <IconBtn icon={X} onClick={onClose} title="閉じる" />
      </div>

      <div className="px-4 py-5 flex flex-col items-center" style={{ borderBottom: "1px solid " + T.borderSoft }}>
        {kind === "image" && item.link ? (
          <img src={item.link} alt={item.name} className="rounded-lg mb-3" style={{ maxWidth: "100%", maxHeight: 160, objectFit: "contain" }} />
        ) : kind === "video" && item.link ? (
          <video src={item.link} controls className="rounded-lg mb-3" style={{ maxWidth: "100%", maxHeight: 160 }} />
        ) : kind === "audio" && item.link ? (
          <div className="w-full mb-3"><Icon size={36} style={{ color, margin: "0 auto 8px", display: "block" }} /><audio src={item.link} controls style={{ width: "100%" }} /></div>
        ) : (
          <Icon size={44} style={{ color, marginBottom: 10 }} />
        )}

        {editing ? (
          <input
            autoFocus
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => { setEditing(false); if (nameDraft.trim() && nameDraft !== item.name) onRename(nameDraft.trim()); }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="w-full text-center rounded px-2 py-1 outline-none"
            style={{ background: T.panel2, border: "1px solid " + T.accent, color: T.text, fontSize: 13.5 }}
          />
        ) : (
          <button onClick={() => setEditing(true)} className="flex items-center gap-1.5 max-w-full" style={{ background: "transparent", border: "none", cursor: "pointer" }}>
            <span className="truncate" style={{ fontSize: 13.5, color: T.text, fontWeight: 500 }}>{item.name}</span>
            <Pencil size={11} style={{ color: T.textFaint, flexShrink: 0 }} />
          </button>
        )}
      </div>

      <div className="px-4 py-4 flex flex-col gap-2.5" style={{ borderBottom: "1px solid " + T.borderSoft }}>
        <MetaRow label="サイズ" value={item.type === "folder" ? `${item.childrenCount ?? "—"} 項目` : fmtBytes(item.size)} />
        <MetaRow label="更新日" value={fmtDate(item.createTime)} />
        {item.type === "file" && <MetaRow label="種類" value={item.mimetype || "—"} mono />}
        {item.type === "file" && item.md5 && <MetaRow label="MD5" value={item.md5} mono small />}
        {item.downloadCount !== undefined && <MetaRow label="ダウンロード数" value={String(item.downloadCount)} />}
        <MetaRow label="公開状態" value={item.public ? "公開" : "非公開"} />
      </div>

      <div className="px-4 py-4 flex flex-col gap-2" style={{ borderBottom: "1px solid " + T.borderSoft }}>
        <span style={{ fontSize: 11, color: T.textFaint, fontFamily: T.fontMono, marginBottom: 2 }}>リンク</span>
        {item.code && (
          <LinkRow label="共有ページ" value={`https://gofile.io/d/${item.code}`} onCopy={() => copy(`https://gofile.io/d/${item.code}`, "共有ページのリンク")} />
        )}
        {item.type === "file" && (item.link || item._directLink) && (
          <LinkRow label="ダイレクトリンク" value={item._directLink || item.link} onCopy={() => copy(item._directLink || item.link, "ダイレクトリンク")} />
        )}
        {item.type === "file" && !(item.link || item._directLink) && (
          <Btn icon={Link2} onClick={onCreateDirectLink}>ダイレクトリンクを作成</Btn>
        )}
      </div>

      <div className="px-4 py-4 flex flex-col gap-2">
        <Btn icon={item.public ? Lock : Globe} onClick={onTogglePublic}>{item.public ? "非公開にする" : "公開する"}</Btn>
        {item.type === "file" && <Btn icon={Lock} onClick={onPassword}>パスワード保護</Btn>}
        <Btn icon={FolderInput} onClick={onMove}>移動</Btn>
        <Btn icon={Copy} onClick={onCopy}>コピー</Btn>
        <Btn variant="danger" icon={Trash2} onClick={onDelete}>削除</Btn>
      </div>
    </div>
  );
}

function MetaRow({ label, value, mono, small }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span style={{ fontSize: 12, color: T.textFaint, flexShrink: 0 }}>{label}</span>
      <span className="text-right truncate" style={{ fontSize: small ? 10.5 : 12, color: T.textDim, fontFamily: mono ? T.fontMono : T.fontBody }} title={value}>{value}</span>
    </div>
  );
}

function LinkRow({ label, value, onCopy }) {
  return (
    <div className="rounded-lg px-2.5 py-2" style={{ background: T.panel2, border: "1px solid " + T.border }}>
      <div className="flex items-center justify-between">
        <span style={{ fontSize: 10.5, color: T.textFaint }}>{label}</span>
        <div className="flex items-center gap-1">
          <a href={value} target="_blank" rel="noreferrer" style={{ color: T.textDim }}><ExternalLink size={12} /></a>
          <button onClick={onCopy} style={{ background: "transparent", border: "none", color: T.accent, cursor: "pointer" }}><Copy size={12} /></button>
        </div>
      </div>
      <div className="truncate mt-1" style={{ fontSize: 11, color: T.text, fontFamily: T.fontMono }}>{value}</div>
    </div>
  );
}

function CreateFolderModal({ onClose, onCreate }) {
  const [name, setName] = useState("");
  return (
    <Modal title="新しいフォルダ" onClose={onClose}>
      <TextField value={name} onChange={setName} placeholder="フォルダ名" autoFocus onEnter={() => onCreate(name)} />
      <div className="flex justify-end gap-2 mt-4">
        <Btn variant="ghost" onClick={onClose}>キャンセル</Btn>
        <Btn variant="primary" icon={FolderPlus} disabled={!name.trim()} onClick={() => onCreate(name)}>作成</Btn>
      </div>
    </Modal>
  );
}

function ConfirmDeleteModal({ count, onClose, onConfirm }) {
  return (
    <Modal title="削除の確認" onClose={onClose}>
      <div className="flex items-start gap-2.5">
        <AlertTriangle size={18} style={{ color: T.danger, flexShrink: 0, marginTop: 1 }} />
        <p style={{ fontSize: 13, color: T.text, lineHeight: 1.6 }}>{count}件のアイテムを削除します。この操作は取り消せません。よろしいですか？</p>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <Btn variant="ghost" onClick={onClose}>キャンセル</Btn>
        <Btn variant="danger" icon={Trash2} onClick={onConfirm}>削除する</Btn>
      </div>
    </Modal>
  );
}

function PasswordModal({ item, onClose, onSubmit }) {
  const [pw, setPw] = useState("");
  return (
    <Modal title={`パスワード保護 — ${item.name}`} onClose={onClose}>
      <p style={{ fontSize: 12, color: T.textDim, marginBottom: 10, lineHeight: 1.6 }}>共有ページにアクセスする際に必要なパスワードを設定します。空欄で送信するとパスワードを削除します。</p>
      <TextField value={pw} onChange={setPw} placeholder="新しいパスワード" type="password" autoFocus onEnter={() => onSubmit(pw)} />
      <div className="flex justify-end gap-2 mt-4">
        <Btn variant="ghost" onClick={onClose}>キャンセル</Btn>
        <Btn variant="primary" icon={Lock} onClick={() => onSubmit(pw)}>{pw ? "設定する" : "削除する"}</Btn>
      </div>
    </Modal>
  );
}

function MoveCopyModal({ mode, count, breadcrumb, onClose, onConfirm }) {
  const [destId, setDestId] = useState("");
  return (
    <Modal title={mode === "move" ? `移動 (${count}件)` : `コピー (${count}件)`} onClose={onClose}>
      <p style={{ fontSize: 11.5, color: T.textFaint, marginBottom: 8 }}>クイック選択:</p>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {breadcrumb.map((b) => (
          <button
            key={b.id}
            onClick={() => setDestId(b.id)}
            className="rounded-md px-2.5 py-1"
            style={{ fontSize: 11.5, background: destId === b.id ? T.accentSoft : T.panel2, color: destId === b.id ? T.accent : T.textDim, border: "1px solid " + (destId === b.id ? "rgba(45,232,196,0.4)" : T.border), cursor: "pointer" }}
          >
            {b.name}
          </button>
        ))}
      </div>
      <p style={{ fontSize: 11.5, color: T.textFaint, marginBottom: 6 }}>または移動先のフォルダIDを直接入力:</p>
      <TextField value={destId} onChange={setDestId} placeholder="folderId" onEnter={() => destId && onConfirm(destId)} />
      <div className="flex justify-end gap-2 mt-4">
        <Btn variant="ghost" onClick={onClose}>キャンセル</Btn>
        <Btn variant="primary" icon={mode === "move" ? FolderInput : Copy} disabled={!destId} onClick={() => onConfirm(destId)}>
          {mode === "move" ? "移動する" : "コピーする"}
        </Btn>
      </div>
    </Modal>
  );
}

function GlobalStyle() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');
      * { box-sizing: border-box; }
      ::-webkit-scrollbar { width: 8px; height: 8px; }
      ::-webkit-scrollbar-track { background: transparent; }
      ::-webkit-scrollbar-thumb { background: ${T.border}; border-radius: 8px; }
      ::-webkit-scrollbar-thumb:hover { background: ${T.textFaint}; }
      input::placeholder { color: ${T.textFaint}; }
      table { font-family: ${T.fontBody}; }
      a { text-decoration: none; }
    `}</style>
  );
}
