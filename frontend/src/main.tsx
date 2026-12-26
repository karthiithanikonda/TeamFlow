import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import { ApiError } from './api/client';
import { App } from './App';
import { RealtimeProvider } from './context/realtime';
import { SessionProvider } from './context/session';
import { ThemeProvider } from './context/theme';
import './styles/index.css';

const client: QueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Asking again cannot fix a refused request, only a lost one.
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
    },
  },
});
// When a session ends elsewhere, the next refused request leads back to the login page.
client.getQueryCache().subscribe((event) => {
  const error = event.type === 'updated' && event.action.type === 'error' ? event.action.error : null;
  if (error instanceof ApiError && error.code === 'UNAUTHENTICATED') client.setQueryData(['session'], null);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <SessionProvider>
          <RealtimeProvider>
            <App />
          </RealtimeProvider>
        </SessionProvider>
      </QueryClientProvider>
      <Toaster position="bottom-right" toastOptions={{ style: { background: 'var(--surface)', color: 'var(--ink)', borderColor: 'var(--line)' } }} />
    </ThemeProvider>
  </StrictMode>,
);
