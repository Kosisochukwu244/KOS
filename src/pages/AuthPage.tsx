import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';

interface AuthPageProps {
  mode: 'login' | 'signup';
  onAuthSuccess: () => Promise<void>;
}

export function AuthPage({ mode, onAuthSuccess }: AuthPageProps) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await api.signup({ name, email, password });
      } else {
        await api.login({ email, password });
      }
      await onAuthSuccess();
      navigate('/dashboard/live');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4FAF6] flex flex-col justify-center px-4 py-12">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="text-center space-y-2">
          <Link to="/" className="font-display text-2xl font-bold text-[#0B5D33]">
            Kdroid
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1A10]">
            {mode === 'signup' ? 'Join the live scouting demo' : 'Sign in to Kdroid'}
          </h1>
          <p className="text-sm text-[#55665B]">
            {mode === 'signup'
              ? 'No email verification required. Enter your name to step straight into the queue.'
              : 'Access the crop scouting dashboard and live robot queue.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="kd-card p-6 sm:p-8 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEE2E2] p-3.5 text-sm text-[#B91C1C] flex items-start gap-2.5"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-name" className="block text-sm font-semibold text-[#0B1A10]">
                Your name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ada Okafor"
                className="w-full min-h-[44px] rounded-xl border border-[#DCE8E0] px-3.5 text-base focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="block text-sm font-semibold text-[#0B1A10]">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full min-h-[44px] rounded-xl border border-[#DCE8E0] px-3.5 text-base focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="block text-sm font-semibold text-[#0B1A10]">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full min-h-[44px] rounded-xl border border-[#DCE8E0] px-3.5 text-base focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            {submitting
              ? mode === 'signup'
                ? 'Creating account…'
                : 'Signing in…'
              : mode === 'signup'
                ? 'Enter live demo'
                : 'Sign in'}
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>

        <p className="text-center text-sm text-[#55665B]">
          {mode === 'signup' ? (
            <>
              Already have an account?{' '}
              <Link to="/login" className="font-semibold text-[#15803D] hover:underline">
                Log in
              </Link>
            </>
          ) : (
            <>
              New to the demo?{' '}
              <Link to="/signup" className="font-semibold text-[#15803D] hover:underline">
                Sign up in seconds
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
