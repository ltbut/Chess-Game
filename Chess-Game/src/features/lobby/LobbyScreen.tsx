import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { TIME_CONTROLS, useGameStore } from '../../stores/useGameStore';
import { roomService } from '../../services/roomService';
import type { RoomMode } from '../../types/room';
import { ChangelogSection } from './ChangelogSection';
import { AppTopBar } from '../../components/layout/AppTopBar';
import {
  AlertCircle,
  Check,
  Clock3,
  Copy,
  DoorOpen,
  PlusCircle,
  Shield,
  Sparkles,
  Trophy,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';

const MODE_OPTIONS: { id: RoomMode; label: string }[] = [
  { id: 'card', label: 'Chessard (Thẻ bài)' },
  { id: 'classic', label: 'Classic Chess' },
];

const PRESET_LABELS: Record<string, string> = {
  '3+0': 'Bullet',
  '5+0': 'Blitz',
  '10+0': 'Rapid',
  '15+10': 'Classical',
  '30+0': 'Classical+',
};

export function LobbyScreen() {
  const { user, profile } = useAuth();
  const { selectedTimeControlMs, selectedIncrementMs, setTimeControl } = useGameStore();
  const navigate = useNavigate();
  const [mode, setMode] = useState<RoomMode>('card');
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState('');
  const [createdCode, setCreatedCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);

  useEffect(() => {
    if (!user) return;

    void roomService.setPresence(user.uid, null).catch((presenceError: unknown) => {
      console.error('Failed to set lobby presence:', presenceError);
      setOnlineCount(0);
    });

    const unsubscribe = roomService.subscribeToOnlineCount(
      setOnlineCount,
      () => setOnlineCount(0),
    );

    return () => {
      unsubscribe();
      void roomService.clearPresence(user.uid).catch(() => undefined);
    };
  }, [user]);

  const rankClassic = profile?.rankClassic ?? 1200;
  const rankCard = profile?.rankCard ?? 1200;
  const selectedControl = TIME_CONTROLS.find((tc) => tc.initialMs === selectedTimeControlMs && tc.incrementMs === selectedIncrementMs);

  const handleCreateRoom = async () => {
    if (!user) return navigate('/login');
    setBusy('create');
    setError('');
    setCreatedCode('');
    try {
      const code = await roomService.createRoom(
        {
          uid: user.uid,
          displayName: profile?.displayName || user.displayName || 'Player',
          photoURL: profile?.photoURL ?? user.photoURL ?? null,
          rank: mode === 'card' ? rankCard : rankClassic,
        },
        { initialMs: selectedTimeControlMs, incrementMs: selectedIncrementMs },
        mode,
      );
      setCreatedCode(code);
      navigate(`/room/${code}`);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Could not create the room.');
    } finally {
      setBusy(null);
    }
  };

  const handleJoinRoom = async () => {
    if (!user) return navigate('/login');
    const code = roomCode.trim().toUpperCase();
    if (code.length !== 6) {
      setError('Room code must be 6 characters.');
      return;
    }
    setBusy('join');
    setError('');
    try {
      await roomService.joinRoom(code, {
        uid: user.uid,
        displayName: profile?.displayName || user.displayName || 'Player',
        photoURL: profile?.photoURL ?? user.photoURL ?? null,
        rank: mode === 'card' ? rankCard : rankClassic,
      });
      navigate(`/room/${code}`);
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : 'Could not join the room.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopyCode = async () => {
    if (!createdCode) return;
    try {
      await navigator.clipboard.writeText(createdCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (copyError) {
      console.error('Could not copy room code:', copyError);
    }
  };

  return (
    <div className="min-h-screen bg-[#080f1f] bg-cover bg-center bg-fixed text-[#e8edf7]" style={{ backgroundImage: "linear-gradient(rgba(5, 12, 27, 0.82), rgba(5, 12, 27, 0.9)), url('/assets/lobby/bg.jpg')" }}>
      <AppTopBar onlineCount={onlineCount} rank={mode === 'card' ? rankCard : rankClassic} />

      <main className="mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-6">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-xl font-bold tracking-wide text-[#f0e9dc] sm:text-2xl">Sảnh Đấu Chiến Thuật</h1>
            <p className="mt-1 text-[11px] text-slate-300">Tạo phòng đấu cùng bạn bè, thiết lập thời gian và chuyển đổi chế độ chơi.</p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
          <div className="space-y-4">
            <section className="rounded-xl border border-white/10 bg-[#151e30]/80 p-4 shadow-xl shadow-black/20 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2"><Users className="h-4 w-4 text-amber-300" /><div><h2 className="text-sm font-bold">Play with a Friend</h2><p className="text-[9px] text-slate-400">Tạo phòng riêng hoặc nhập mã phòng để vào bàn</p></div></div>
                <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-2 py-1 text-[9px] text-amber-200">Private Match</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-white/10 bg-[#111a2a]/80 p-3">
                  <h3 className="text-[11px] font-bold">Create Room</h3>
                  <div className="mb-2 flex items-center gap-2 rounded-md border border-white/10 bg-[#111a2b]/80 p-1.5 text-[9px]">
                    <Shield className="h-3 w-3 text-amber-300" />
                    <span className="font-medium text-slate-200">Chế độ:</span>
                    {MODE_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        onClick={() => setMode(option.id)}
                        className={`ml rounded-md px-2 py-0.5 text-xs font-semibold transition ${mode === option.id ? 'bg-amber-300 text-[#241c09]' : 'text-slate-300 hover:bg-white/5'}`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 min-h-8 text-[9px] leading-relaxed text-slate-400">Khởi tạo bàn đấu mới với bộ luật và thời gian đã chọn. Mode: <span className={`font-bold ${mode === 'card' ? 'text-amber-300' : 'text-sky-300'}`}>{mode === 'card' ? 'Chessard (Thẻ bài)' : 'Classic Chess'}</span></p>
                  {createdCode && <div className="mt-2 flex items-center justify-between rounded-md bg-black/30 px-2 py-1.5 font-mono text-[10px]"><span>{createdCode}</span><button onClick={() => void handleCopyCode()} className="flex items-center gap-1 text-slate-300">{copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}{copied ? 'Đã chép' : 'Sao chép'}</button></div>}
                  <button onClick={() => void handleCreateRoom()} disabled={busy !== null} className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-md bg-[#f2cc4b] text-[11px] font-bold text-[#281e08] transition hover:bg-[#ffdb62] disabled:opacity-60"><PlusCircle className="h-3.5 w-3.5" />{busy === 'create' ? 'Đang tạo…' : 'Create Room'}</button>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#111a2a]/80 p-3">
                  <h3 className="text-[11px] font-bold">Join Room</h3>
                  <p className="mt-1 min-h-8 text-[9px] leading-relaxed text-slate-400">Nhập mã phòng từ bạn bè để tham gia trận đấu.</p>
                  <div className="mt-2 flex h-8 items-center gap-2 rounded-md border border-white/10 bg-[#080e1a] px-2"><DoorOpen className="h-3 w-3 shrink-0 text-slate-400" /><input value={roomCode} onChange={(event) => setRoomCode(event.target.value.toUpperCase())} onKeyDown={(event) => { if (event.key === 'Enter') void handleJoinRoom(); }} maxLength={6} placeholder="NHẬP MÃ (VD: CHS-8492)" className="min-w-0 flex-1 bg-transparent text-[9px] font-mono outline-none placeholder:text-slate-500" /></div>
                  <button onClick={() => void handleJoinRoom()} disabled={busy !== null || roomCode.trim().length !== 6} className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-md border border-white/10 bg-[#252e40] text-[11px] font-bold text-slate-200 transition hover:bg-[#303c52] disabled:opacity-50"><Users className="h-3.5 w-3.5 text-sky-300" />{busy === 'join' ? 'Đang tham gia…' : 'Join Room'}</button>
                </div>
              </div>
              {error && <p role="alert" className="mt-3 flex items-center gap-2 text-[10px] text-red-300"><AlertCircle className="h-3.5 w-3.5" />{error}</p>}
            </section>

            <section className="rounded-xl border border-white/10 bg-[#151e30]/80 p-4 shadow-xl shadow-black/20 sm:p-5">
              <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-sky-300" /><div><h2 className="text-sm font-bold">Time Control</h2><p className="text-[9px] text-slate-400">Đặt thời gian suy nghĩ và cộng giờ mỗi nước đi</p></div></div><span className="rounded-md border border-amber-300/20 bg-black/30 px-2 py-1 font-mono text-[9px] text-amber-200">{selectedControl?.label ?? 'Custom'}</span></div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {TIME_CONTROLS.map((tc, index) => {
                  const active = tc.initialMs === selectedTimeControlMs && tc.incrementMs === selectedIncrementMs;
                  return <button key={tc.label} onClick={() => setTimeControl(tc.initialMs, tc.incrementMs)} className={`rounded-lg border px-3 py-2 text-left transition ${active ? 'border-amber-300/70 bg-amber-300/10 ring-1 ring-amber-300/30' : 'border-white/10 bg-[#111a2a]/80 hover:border-white/20'}`}><span className={`block font-mono text-lg font-bold ${active ? 'text-amber-300' : 'text-slate-100'}`}>{tc.label.replace('+', ' + ')}</span><span className="mt-0.5 block text-[9px] text-slate-400">{PRESET_LABELS[tc.label] ?? `Preset ${index + 1}`}</span></button>;
                })}
              </div>
              <div className="mt-3 flex items-center justify-between rounded-md border border-white/5 bg-black/10 px-3 py-2 text-[9px] text-slate-400"><span>Phút mỗi bên <b className="ml-2 rounded bg-[#080e1a] px-3 py-1 font-mono text-slate-200">{Math.round(selectedTimeControlMs / 60000)}</b></span><span>Cộng mỗi nước <b className="ml-2 rounded bg-[#080e1a] px-3 py-1 font-mono text-slate-200">{Math.round(selectedIncrementMs / 1000)}</b> giây</span></div>
            </section>
          </div>

          <section className="flex flex-col rounded-xl border border-white/10 bg-[#151e30]/80 p-4 shadow-xl shadow-black/20 sm:p-5">
            <div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-2"><Trophy className="h-4 w-4 text-amber-300" /><div><h2 className="text-sm font-bold">Your Stats</h2><p className="text-[9px] text-slate-400">Thành tích xếp hạng mùa 04</p></div></div><span className="text-[9px] font-semibold text-sky-300">{profile ? 'Player' : 'Provisional'}</span></div>
            <div className="space-y-3">
              <EloCard icon={<Sparkles className="h-3 w-3" />} title="Chessard ELO" score={rankCard.toLocaleString()} tone="gold" />
              <EloCard icon={<Shield className="h-3 w-3" />} title="Classic ELO" score={rankClassic.toLocaleString()} tone="blue" />
            </div>
            <div className="mt-auto pt-4"><div className="flex items-center justify-between rounded-md border border-white/5 bg-[#080e1a] p-3"><div><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Bộ bài đang trang bị</p><p className="mt-1 text-[10px] font-semibold text-slate-200">{profile?.decks?.[0]?.name ?? 'Chưa có bộ bài lưu'}</p></div><span className="text-[9px] font-bold text-sky-300">{profile?.decks?.[0]?.cards.length ?? 0}/5 Ready</span></div><div className="mt-3 flex items-center gap-2 text-[9px] text-slate-500"><Wifi className="h-3 w-3" /> Realtime · <Zap className="h-3 w-3 text-amber-300" />{mode === 'card' ? 'Card Mode' : 'Classic Mode'}</div></div>
          </section>
        </div>

        <ChangelogSection />
      </main>
    </div>
  );
}

function EloCard({ icon, title, score, tone }: { icon: React.ReactNode; title: string; score: string; tone: 'gold' | 'blue' }) {
  const gold = tone === 'gold';
  return <div className={`rounded-lg border p-3 ${gold ? 'border-amber-300/20 bg-[#111a2a]/80' : 'border-sky-300/10 bg-[#111a2a]/80'}`}><div className="mb-1 flex items-center justify-between"><span className="flex items-center gap-1.5 text-[10px] font-bold text-slate-200"> <span className={gold ? 'text-amber-300' : 'text-sky-300'}>{icon}</span>{title}</span><span className="text-[9px] font-semibold text-emerald-400">—</span></div><div className={`font-mono text-xl font-bold ${gold ? 'text-amber-300' : 'text-slate-100'}`}>{score}</div><div className="mt-2 h-1 rounded-full bg-white/10"><div className={`h-1 rounded-full ${gold ? 'w-2/3 bg-amber-300' : 'w-1/2 bg-sky-300'}`} /></div></div>;
}
