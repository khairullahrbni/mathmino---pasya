import React, { FormEvent, useState } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { authErrorMessage, login, register } from '../auth/authApi';

type AuthMode = 'login' | 'register';

interface AuthScreenProps {
  onAuthenticated: (username: string) => void;
  initialMessage?: string;
}

const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated, initialMessage }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialMessage ?? '');
  const [notice, setNotice] = useState('');

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    setNotice('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');

    if (mode === 'register') {
      if (!username.trim() || !email.trim() || !password || !confirmation) {
        setError('Semua kolom wajib diisi.');
        return;
      }
      if (!USERNAME_PATTERN.test(username.trim())) {
        setError('Username harus 3-20 karakter: huruf, angka, atau garis bawah.');
        return;
      }
      if (!EMAIL_PATTERN.test(email.trim())) {
        setError('Masukkan alamat email dengan format yang valid.');
        return;
      }
        if (password.length < 8 || password.length > 128) {
          setError('Password harus terdiri dari 8-128 karakter.');
        return;
      }
      if (password !== confirmation) {
        setError('Konfirmasi password belum sama.');
        return;
      }
    } else if (!identifier.trim() || !password) {
      setError('Username/email dan password wajib diisi.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'register') {
        await register(username.trim(), email.trim(), password);
        setPassword('');
        setConfirmation('');
        setIdentifier(username.trim());
        setNotice('Akun berhasil dibuat. Silakan masuk untuk mulai bermain.');
        setMode('login');
      } else {
        const user = await login(identifier.trim(), password);
        onAuthenticated(user.username);
      }
    } catch (requestError) {
      setError(authErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const passwordInput = (value: string, onChange: (value: string) => void, visible: boolean, onToggle: () => void, label: string, autocomplete: string) => (
    <div className="auth-input-wrap">
      <LockKeyhole size={18} aria-hidden="true" />
      <input
        aria-label={label}
        autoComplete={autocomplete}
        className="auth-input"
          maxLength={mode === 'register' ? 128 : undefined}
        minLength={mode === 'register' ? 8 : undefined}
        onChange={event => onChange(event.target.value)}
        placeholder={label}
        required
        type={visible ? 'text' : 'password'}
        value={value}
      />
      <button
        aria-label={visible ? 'Sembunyikan password' : 'Tampilkan password'}
        className="auth-reveal"
        onClick={onToggle}
        type="button"
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );

  return (
    <main className="blue-screen auth-screen flex min-h-[100dvh] w-full items-center justify-center px-4 py-6 sm:px-6">
      <div className="auth-layout w-full max-w-md">
        <header className="mb-6 flex items-center justify-center">
          <div className="home-glass-chip inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold tracking-wide sm:text-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-[#22D3EE] shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
            DOMINO MATEMATIKA SMP
          </div>
        </header>

        <section className="auth-panel rounded-[1.75rem] border border-white/20 p-5 text-white shadow-2xl sm:p-8">
          <div className="mb-6 text-center">
            <p className="text-[2.4rem] font-black leading-none text-white sm:text-5xl" aria-label="MATHMINO">
              MATH<span className="text-[#FACC15]">MINO</span>
            </p>
            <p className="mt-3 text-sm font-semibold text-blue-100">Petualangan matematika dimulai di sini</p>
          </div>

          <div aria-label="Pilih halaman autentikasi" className="auth-tabs mb-6 grid grid-cols-2 rounded-xl p-1" role="tablist">
            <button
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'auth-tab--active' : ''}`}
              onClick={() => switchMode('login')}
              role="tab"
              type="button"
            >Masuk</button>
            <button
              aria-selected={mode === 'register'}
              className={`auth-tab ${mode === 'register' ? 'auth-tab--active' : ''}`}
              onClick={() => switchMode('register')}
              role="tab"
              type="button"
            >Daftar</button>
          </div>

          <div key={mode} className="auth-form-enter">
            <h1 className="text-2xl font-black sm:text-[1.7rem]">
              {mode === 'login' ? 'Selamat Datang Kembali!' : 'Buat Akun Baru'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-blue-100">
              {mode === 'login'
                ? 'Masuk untuk melanjutkan petualangan matematika.'
                : 'Daftar dan mulai petualangan matematika kamu.'}
            </p>

            <form className="mt-6 space-y-4" noValidate onSubmit={handleSubmit}>
              {mode === 'register' ? (
                <>
                  <label className="auth-field-label">
                    Username
                    <span className="auth-input-wrap">
                      <UserRound size={18} aria-hidden="true" />
                      <input
                        autoComplete="username"
                        className="auth-input"
                        maxLength={20}
                        onChange={event => setUsername(event.target.value)}
                        placeholder="Contoh: mathmino_01"
                        required
                        value={username}
                      />
                    </span>
                  </label>
                  <label className="auth-field-label">
                    Email
                    <span className="auth-input-wrap">
                      <Mail size={18} aria-hidden="true" />
                      <input
                        autoComplete="email"
                        className="auth-input"
                        onChange={event => setEmail(event.target.value)}
                        placeholder="nama@email.com"
                        required
                        type="email"
                        value={email}
                      />
                    </span>
                  </label>
                </>
              ) : (
                <label className="auth-field-label">
                  Username atau email
                  <span className="auth-input-wrap">
                    <UserRound size={18} aria-hidden="true" />
                    <input
                      autoComplete="username"
                      className="auth-input"
                      onChange={event => setIdentifier(event.target.value)}
                      placeholder="Username atau email"
                      required
                      value={identifier}
                    />
                  </span>
                </label>
              )}

              <label className="auth-field-label">
                Password
                {passwordInput(password, setPassword, showPassword, () => setShowPassword(value => !value), 'Password', mode === 'login' ? 'current-password' : 'new-password')}
              </label>

              {mode === 'register' && (
                <label className="auth-field-label">
                  Konfirmasi password
                  {passwordInput(confirmation, setConfirmation, showConfirmation, () => setShowConfirmation(value => !value), 'Ulangi password', 'new-password')}
                </label>
              )}

              {error && <p className="auth-message auth-message--error" role="alert">{error}</p>}
              {notice && <p className="auth-message auth-message--success" role="status">{notice}</p>}

              <button className="auth-submit" disabled={busy} type="submit">
                {busy ? (
                  <><span className="auth-spinner" aria-hidden="true" /> Memproses...</>
                ) : (
                  <>{mode === 'login' ? 'Masuk' : 'Daftar'} <ArrowRight size={20} aria-hidden="true" /></>
                )}
              </button>
            </form>

            <p className="mt-5 text-center text-sm text-blue-100">
              {mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'}{' '}
              <button
                className="font-extrabold text-[#FACC15] underline decoration-transparent underline-offset-4 transition hover:decoration-current"
                onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                type="button"
              >
                {mode === 'login' ? 'Daftar' : 'Masuk'}
              </button>
            </p>
          </div>
        </section>

        <p className="mt-5 text-center text-xs font-semibold text-white/70">Belajar, bermain, dan taklukkan tantangan!</p>
      </div>
    </main>
  );
};