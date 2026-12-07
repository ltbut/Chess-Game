import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { AlertCircle, Loader2 } from 'lucide-react';

export function LoginScreen() {
  const { signInWithGoogle, signInWithFacebook, loading, error, user } = useAuth();
  const navigate = useNavigate();
  const [isSigningIn, setIsSigningIn] = useState<'google' | 'facebook' | null>(null);

  useEffect(() => {
    if (user) navigate('/lobby', { replace: true });
  }, [user, navigate]);

  const handleGoogleSignIn = async () => {
    try {
      setIsSigningIn('google');
      await signInWithGoogle();
      navigate('/lobby');
    } catch (err) {
      console.error('Sign in failed:', err);
    } finally {
      setIsSigningIn(null);
    }
  };

  const handleFacebookSignIn = async () => {
    try {
      setIsSigningIn('facebook');
      await signInWithFacebook();
      navigate('/lobby');
    } catch (err) {
      console.error('Sign in failed:', err);
    } finally {
      setIsSigningIn(null);
    }
  };

  const buttonDisabled = isSigningIn !== null || loading;

  return (
    <div
      className="relative min-h-screen overflow-hidden bg-[#071224] text-[#f4f1e8]"
      style={{
        backgroundImage:
          "linear-gradient(rgba(4, 13, 29, 0.72), rgba(4, 12, 27, 0.88)), url('/assets/lobby/bg.jpg')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      {/* Soft vignette matching the cinematic login artwork. */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_20%,rgba(2,8,20,0.48)_100%)]" />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5 sm:px-10">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#b99235]/60 bg-[#182239]/90 text-[#e8bd45] shadow-lg">
            <img src="/favicon.svg" alt="" className="h-5 w-5 object-contain" />
          </div>
          <span className="font-serif text-base font-semibold tracking-wide text-[#e8edf7]">Chessard</span>
        </div>
      </header>

      <main className="relative z-10 flex min-h-[calc(100vh-132px)] items-center justify-center px-4 py-8">
        <section className="w-full max-w-[330px] rounded-xl border border-[#34415a]/80 bg-[#151e31]/95 px-6 py-6 shadow-[0_22px_70px_rgba(0,0,0,0.45)] backdrop-blur-sm sm:px-7">
          <div className="mb-5 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-[#806529]/70 bg-[#273047] shadow-inner">
              <img src="/favicon.svg" alt="" className="h-7 w-7 object-contain" />
            </div>
            <h1 className="font-serif text-[30px] font-bold tracking-tight text-[#f5f3ed]">Chessard</h1>
          </div>

          <div className="mb-5 flex items-center gap-3 text-[9px] font-semibold tracking-[0.16em] text-[#d8c58d]">
            <span className="h-px flex-1 bg-[#3b465c]" />
            ĐĂNG NHẬP ĐỂ VÀO SẢNH
            <span className="h-px flex-1 bg-[#3b465c]" />
          </div>

          {error && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-3">
            <button
              onClick={() => void handleGoogleSignIn()}
              disabled={buttonDisabled}
              className="flex h-9 w-full items-center justify-center gap-2 rounded-md border border-[#c9d0e4] bg-[#e4e8f8] text-xs font-semibold text-[#263047] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSigningIn === 'google' ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
              Tiếp tục với Google
            </button>
            <button
              onClick={() => void handleFacebookSignIn()}
              disabled={buttonDisabled}
              className="flex h-9 w-full items-center justify-center gap-2 rounded-md border border-[#087ca8] bg-[#08a5d8] text-xs font-semibold text-[#062437] transition hover:bg-[#19b8e7] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSigningIn === 'facebook' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FacebookIcon />}
              Tiếp tục với Facebook
            </button>
          </div>

          {/* <p className="mt-4 text-center text-[9px] leading-relaxed text-[#9ea9bc]">
            Bằng việc đăng nhập, bạn đồng ý với điều khoản dịch vụ và
            <br />Chính sách bảo mật của Chessard.
          </p> */}
        </section>
      </main>

      <footer className="relative z-10 pb-3 text-center text-[9px] text-[#d8bd7c]">
        Chessard Tactical Arena · Classic &amp; Card Mode
      </footer>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}
