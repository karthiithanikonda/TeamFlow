import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { api } from '@/api/client';
import { FormError } from '@/components/common/form-error';
import { ErrorState, Spinner } from '@/components/common/states';
import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/fields';
import { useSession } from '@/context/session';
import type { Session } from '@/types';
import { applyServerError } from '@/utils/form';
import { label } from '@/utils/format';

function AuthCard({ title, intro, children, footer }: { title: string; intro?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 inline-block"><Logo /></Link>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {intro && <p className="mt-1.5 text-muted">{intro}</p>}
        <div className="mt-6">{children}</div>
        {footer && <p className="mt-6 text-sm text-muted">{footer}</p>}
        {import.meta.env.DEV && <p className="mt-8 border-t pt-4 text-[0.8125rem] text-muted">Development: emails are not really sent. <Link to="/dev/inbox" className="font-medium text-brand underline">Read them in the inbox</Link>.</p>}
      </div>
    </div>
  );
}

const linkClass = 'font-medium text-brand underline-offset-2 hover:underline';
const email = z.string().trim().pipe(z.email('Enter a valid email address.'));
const newPassword = z.string().min(10, 'Use at least 10 characters.').max(128).regex(/[a-zA-Z]/, 'Include at least one letter.').regex(/[0-9]/, 'Include at least one number.');

/** Only paths inside this app are accepted, so a crafted link cannot send people elsewhere after login. */
export const safeNext = (value: string | null) => (value && /^\/(?![/\\])/.test(value) ? value : '/dashboard');

const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password.') });
export function LoginPage() {
  const { session, signIn } = useSession();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: params.get('email') ?? '', password: '' } });
  if (session) return <Navigate to={next} replace />;
  return (
    <AuthCard title="Log in" footer={<>New here? <Link to={`/register?next=${encodeURIComponent(next)}`} className={linkClass}>Create an account</Link></>}>
      <form noValidate className="space-y-4" onSubmit={handleSubmit((values) => api.post<Session>('/auth/login', values).then(signIn, (error) => applyServerError(error, setError, ['email', 'password'])))}>
        <FormError message={errors.root?.message} />
        <Field label="Email" error={errors.email?.message}>{(props) => <Input type="email" autoComplete="email" autoFocus {...props} {...register('email')} />}</Field>
        <Field label="Password" error={errors.password?.message}>{(props) => <Input type="password" autoComplete="current-password" {...props} {...register('password')} />}</Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>Log in</Button>
        <Link to="/forgot-password" className={`${linkClass} text-sm`}>Forgot your password?</Link>
      </form>
    </AuthCard>
  );
}

const registerSchema = z.object({ name: z.string().trim().min(2, 'Enter your name.').max(80), email, password: newPassword });
export function RegisterPage() {
  const { session, signIn } = useSession();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(registerSchema), defaultValues: { name: '', email: params.get('email') ?? '', password: '' } });
  if (session) return <Navigate to={next} replace />;
  return (
    <AuthCard title="Create your account" footer={<>Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`} className={linkClass}>Log in</Link></>}>
      <form noValidate className="space-y-4" onSubmit={handleSubmit((values) => api.post<Session>('/auth/register', values).then(signIn, (error) => applyServerError(error, setError, ['name', 'email', 'password'])))}>
        <FormError message={errors.root?.message} />
        <Field label="Full name" error={errors.name?.message}>{(props) => <Input autoComplete="name" autoFocus {...props} {...register('name')} />}</Field>
        <Field label="Email" error={errors.email?.message}>{(props) => <Input type="email" autoComplete="email" {...props} {...register('email')} />}</Field>
        <Field label="Password" hint="At least 10 characters with a letter and a number." error={errors.password?.message}>{(props) => <Input type="password" autoComplete="new-password" {...props} {...register('password')} />}</Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>Create account</Button>
      </form>
    </AuthCard>
  );
}

const forgotSchema = z.object({ email });
export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState('');
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });
  if (sentTo) return <AuthCard title="Check your email" intro={`If ${sentTo} has an account, a link to choose a new password is on its way. It works for 30 minutes.`} footer={<Link to="/login" className={linkClass}>Back to login</Link>}>{null}</AuthCard>;
  return (
    <AuthCard title="Reset your password" intro="Enter your email and we will send you a link." footer={<Link to="/login" className={linkClass}>Back to login</Link>}>
      <form noValidate className="space-y-4" onSubmit={handleSubmit((values) => api.post('/auth/forgot-password', values).then(() => setSentTo(values.email), (error) => applyServerError(error, setError, ['email'])))}>
        <FormError message={errors.root?.message} />
        <Field label="Email" error={errors.email?.message}>{(props) => <Input type="email" autoComplete="email" autoFocus {...props} {...register('email')} />}</Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>Send link</Button>
      </form>
    </AuthCard>
  );
}

const resetSchema = z.object({ password: newPassword, repeat: z.string() }).refine((value) => value.password === value.repeat, { path: ['repeat'], error: 'The passwords do not match.' });
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(resetSchema), defaultValues: { password: '', repeat: '' } });
  const submit = handleSubmit(async ({ password }) => {
    try {
      await api.post('/auth/reset-password', { token: params.get('token') ?? '', password });
      toast.success('Password changed. Log in with the new one.');
      void navigate('/login');
    } catch (error) {
      applyServerError(error, setError, ['password']);
    }
  });
  return (
    <AuthCard title="Choose a new password" footer={<Link to="/forgot-password" className={linkClass}>Ask for a new link</Link>}>
      <form noValidate className="space-y-4" onSubmit={submit}>
        <FormError message={errors.root?.message} />
        <Field label="New password" hint="At least 10 characters with a letter and a number." error={errors.password?.message}>{(props) => <Input type="password" autoComplete="new-password" autoFocus {...props} {...register('password')} />}</Field>
        <Field label="Repeat password" error={errors.repeat?.message}>{(props) => <Input type="password" autoComplete="new-password" {...props} {...register('repeat')} />}</Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>Save password</Button>
      </form>
    </AuthCard>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { session, refresh } = useSession();
  const [state, setState] = useState<'working' | 'done' | string>('working');
  const started = useRef(false);
  useEffect(() => {
    // The token works once, and React runs effects twice in development.
    if (started.current) return;
    started.current = true;
    api.post('/auth/verify-email', { token: params.get('token') ?? '' }).then(() => refresh().then(() => setState('done')), (error: Error) => setState(error.message));
  }, [params, refresh]);
  if (state === 'working') return <AuthCard title="Confirming your email"><Spinner /></AuthCard>;
  if (state !== 'done') return <AuthCard title="This link did not work" intro={state} footer={<Link to="/dashboard" className={linkClass}>Continue to TeamFlow</Link>}>{null}</AuthCard>;
  return (
    <AuthCard title="Email confirmed" intro="Your account is ready.">
      <Button asChild className="w-full"><Link to={session ? '/dashboard' : '/login'}>{session ? 'Continue' : 'Log in'}</Link></Button>
    </AuthCard>
  );
}

interface Preview {
  email: string;
  role: string;
  organizationName: string;
  invitedBy: string | null;
  hasAccount: boolean;
}
export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { session, refresh, switchOrg, signOut } = useSession();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const preview = useQuery({ queryKey: ['invitation', token], queryFn: () => api.post<Preview>('/invitations/preview', { token }), staleTime: Infinity, retry: false });
  if (preview.isPending) return <AuthCard title="Opening your invitation"><Spinner /></AuthCard>;
  if (preview.isError) return <AuthCard title="Invitation"><ErrorState error={preview.error} /></AuthCard>;

  const { data } = preview;
  const here = encodeURIComponent(`/invitations/accept?token=${token}`);
  const intro = `${data.invitedBy ?? 'An administrator'} invited ${data.email} to join as ${label(data.role).toLowerCase()}.`;
  const accept = async () => {
    setPending(true);
    try {
      const { organizationId } = await api.post<{ organizationId: string }>('/invitations/accept', { token });
      await refresh();
      switchOrg(organizationId);
      toast.success(`Welcome to ${data.organizationName}`);
      void navigate('/dashboard');
    } catch (error) {
      toast.error((error as Error).message);
      setPending(false);
    }
  };
  return (
    <AuthCard title={`Join ${data.organizationName}`} intro={intro}>
      {!session ? (
        <Button asChild className="w-full">
          <Link to={`/${data.hasAccount ? 'login' : 'register'}?email=${encodeURIComponent(data.email)}&next=${here}`}>{data.hasAccount ? 'Log in to accept' : 'Create an account to accept'}</Link>
        </Button>
      ) : session.user.email === data.email ? (
        <Button className="w-full" loading={pending} onClick={() => void accept()}>Accept invitation</Button>
      ) : (
        <div className="space-y-3">
          <p>You are logged in as {session.user.email}. Log out and use {data.email} to accept.</p>
          <Button variant="outline" className="w-full" onClick={() => void signOut()}>Log out</Button>
        </div>
      )}
    </AuthCard>
  );
}
