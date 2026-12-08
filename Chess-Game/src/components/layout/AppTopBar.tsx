import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { ChevronDown, LogOut, Settings } from 'lucide-react';

/**
 * The top bar shared by the lobby and the collection screen.
 *
 * It owns the brand mark, the utility buttons and the profile menu, so both
 * screens show the same navigation.
 */
export function AppTopBar({ onlineCount, rank }: { onlineCount?: number | null; rank?: number }) {
  const { user, profile, signOutUser } = useAuth();
  const navigate = useNavigate();
  const [showUserMenu, setShowUserMenu] = useState(false);

  const displayName = profile?.displayName || user?.displayName || 'Guest';
  const elo = rank ?? profile?.rankClassic ?? 1200;

  const handleSignOut = async () => {
    try {
      await signOutUser();
      navigate('/login');
    } catch (signOutError) {
      console.error('Sign out failed:', signOutError);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#080f1f]/90 backdrop-blur-md">
      <div className="mx-auto flex h-12 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate('/lobby')} className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#a78637]/60 bg-[#1b263c]">
              <img src="/favicon.svg" alt="" className="h-4 w-4 object-contain" />
            </span>
            <span className="font-serif text-sm font-bold">Chessard</span>
          </button>
          {onlineCount !== undefined && onlineCount !== null && (
            <span className="ml-2 hidden rounded-full border border-slate-600/60 bg-slate-800/70 px-2.5 py-1 text-[9px] text-slate-300 sm:inline-flex">
              <i className="mr-1.5 mt-1 h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {onlineCount.toLocaleString()} đang online
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => navigate('/collection')}
            aria-label="Card collection"
            className="rounded-md border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10"
          >
            <img src="/assets/card-icon/card-icon.png" alt="" className="h-3.5 w-3.5 object-contain" />
          </button>
          <button
            aria-label="Settings"
            className="rounded-md border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <div className="relative ml-1">
            <button
              onClick={() => setShowUserMenu((value) => !value)}
              className="flex items-center gap-2 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-left hover:bg-white/10"
            >
              {profile?.photoURL || user?.photoURL ? (
                <img src={profile?.photoURL || user?.photoURL || ''} alt="" className="h-6 w-6 rounded-full object-cover" />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#d7ae33] text-[9px] font-bold text-[#241c09]">
                  {displayName.slice(0, 2).toUpperCase()}
                </span>
              )}
              <span className="hidden text-[9px] leading-tight sm:block">
                <b className="block max-w-28 truncate text-slate-200">{displayName}</b>
                <span className="text-amber-300">{elo} ELO</span>
              </span>
              <ChevronDown className="h-3 w-3 text-slate-400" />
            </button>
            {showUserMenu && (
              <div className="absolute right-0 top-full mt-2 w-48 rounded-lg border border-white/10 bg-[#151e31] p-2 shadow-xl">
                <p className="truncate px-2 py-1 text-xs text-slate-400">{profile?.email}</p>
                <button
                  onClick={() => void handleSignOut()}
                  className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-xs text-red-300 hover:bg-white/5"
                >
                  <LogOut className="h-3.5 w-3.5" />Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
