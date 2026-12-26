import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageSquare, Paperclip, Pencil, SendHorizontal, SquarePen, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, fileUrl } from '@/api/client';
import { Avatar } from '@/components/common/bits';
import { MemberSelect } from '@/components/common/person-select';
import { EmptyState, QueryView, Spinner } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/fields';
import { useRealtime, useRoom } from '@/context/realtime';
import { useOrg, useSession, useUser } from '@/context/session';
import { useAction } from '@/hooks/use-action';
import type { Conversation, Message, MessagePage } from '@/types';
import { cn } from '@/utils/cn';
import { formatBytes, formatDay, formatTime, localDay, timeAgo } from '@/utils/format';

const Hash = ({ name }: { name: string }) => <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-ink/7 text-xs font-semibold">{name}</span>;

export function MessagesPage() {
  const { conversationId } = useParams();
  const org = useOrg();
  const { can } = useSession();
  const user = useUser();
  const navigate = useNavigate();
  const [writing, setWriting] = useState(false);
  const query = useQuery({ queryKey: ['conversations'], queryFn: () => api.get<Conversation[]>('/conversations') });
  const open = useAction((userId: string) => api.post<{ id: string }>('/conversations/direct', { userId }), { refresh: ['conversations'], onSuccess: ({ id }) => { setWriting(false); void navigate(`/messages/${id}`); } });
  const current = query.data?.find(({ id }) => id === conversationId);
  return (
    <div className="grid h-[calc(100dvh-7.5rem)] min-h-96 grid-cols-1 overflow-hidden rounded-xl border bg-surface md:grid-cols-[18rem_minmax(0,1fr)]" key={org.id}>
      <div className={cn('flex min-h-0 flex-col border-r', conversationId && 'max-md:hidden')}>
        <header className="flex items-center justify-between border-b px-4 py-2.5">
          <h1 className="font-semibold">Messages</h1>
          {can('messages.direct') && <Button variant="ghost" size="icon" aria-label="New message" onClick={() => setWriting(true)}><SquarePen /></Button>}
        </header>
        <div className="flex-1 overflow-y-auto">
          <QueryView query={query}>
            {(conversations) => conversations.length === 0 ? <EmptyState icon={MessageSquare} title="No conversations yet">Every project has a chat. You can also write to one person.</EmptyState> : (
              <ul>
                {conversations.map((item) => (
                  <li key={item.id}>
                    <Link to={`/messages/${item.id}`} aria-current={item.id === conversationId ? 'page' : undefined} className={cn('flex items-center gap-3 px-4 py-2.5 hover:bg-ink/4', item.id === conversationId && 'bg-brand-soft hover:bg-brand-soft')}>
                      {item.type === 'PROJECT' ? <Hash name={item.project?.key ?? '#'} /> : <Avatar person={item.person} size={36} presence />}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2"><span className={cn('truncate text-sm', item.unreadCount > 0 ? 'font-semibold' : 'font-medium')}>{item.title}</span>{item.lastMessage && <span className="text-xs whitespace-nowrap text-muted">{timeAgo(item.lastMessage.createdAt)}</span>}</span>
                        <span className="flex items-center gap-2"><span className="flex-1 truncate text-[0.8125rem] text-muted">{item.lastMessage ? (item.lastMessage.deleted ? 'Message deleted' : item.lastMessage.body || 'Sent a file') : 'No messages yet'}</span>{item.unreadCount > 0 && <span className="rounded-full bg-brand px-1.5 text-xs font-semibold text-brand-ink" aria-label={`${item.unreadCount} unread`}>{item.unreadCount}</span>}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </div>
      </div>
      {conversationId ? <Chat key={conversationId} id={conversationId} conversation={current} /> : <div className="hidden place-items-center md:grid"><EmptyState icon={MessageSquare} title="Choose a conversation" /></div>}
      <Dialog open={writing} onOpenChange={setWriting} title="New message"><MemberSelect aria-label="Person" exclude={[user.id]} value="" disabled={open.isPending} onChange={(event) => event.target.value && open.mutate(event.target.value)} /></Dialog>
    </div>
  );
}

function Chat({ id, conversation }: { id: string; conversation?: Conversation }) {
  const user = useUser();
  const client = useQueryClient();
  const { socket, online } = useRealtime();
  useRoom('conversation', id);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [typing, setTyping] = useState<Record<string, string>>({});
  const list = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);
  const nearEnd = useRef(true);

  const query = useInfiniteQuery({
    queryKey: ['messages', id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.get<MessagePage>(`/conversations/${id}/messages`, { before: pageParam }),
    getNextPageParam: (page) => (page.hasMore ? page.messages[0]?.id : undefined),
  });
  const messages = query.data ? [...query.data.pages].reverse().flatMap((page) => page.messages) : [];
  const info = query.data?.pages[0];
  const lastId = messages.at(-1)?.id;

  useEffect(() => {
    if (!socket) return;
    const refresh = () => void client.invalidateQueries({ queryKey: ['messages', id] });
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const clear = (userId: string) => setTyping(({ [userId]: _gone, ...rest }) => rest);
    const onNew = (message: Message) => { if (message.conversationId === id) { if (message.sender) clear(message.sender.id); refresh(); } };
    const onTyping = (event: { conversationId: string; userId: string; name: string }) => {
      if (event.conversationId !== id) return;
      setTyping((current) => ({ ...current, [event.userId]: event.name }));
      clearTimeout(timers.get(event.userId));
      timers.set(event.userId, setTimeout(() => clear(event.userId), 3500));
    };
    socket.on('message:new', onNew).on('message:updated', refresh).on('message:read', refresh).on('typing', onTyping);
    return () => {
      socket.off('message:new', onNew).off('message:updated', refresh).off('message:read', refresh).off('typing', onTyping);
      timers.forEach(clearTimeout);
    };
  }, [socket, id, client]);

  // Reading the newest message marks the conversation as read, but only while the tab is visible.
  useEffect(() => {
    if (!lastId) return;
    const mark = () => {
      if (document.visibilityState !== 'visible') return;
      void api.post(`/conversations/${id}/read`).then(() => { void client.invalidateQueries({ queryKey: ['conversations'] }); void client.invalidateQueries({ queryKey: ['notifications'] }); }, () => undefined);
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [id, lastId, client]);

  // Follow new messages, unless the person scrolled up to read older ones.
  useLayoutEffect(() => {
    if (nearEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lastId, messages.length]);

  const send = useAction(
    async () => (file ? api.upload(`/conversations/${id}/files`, file, 'POST', { body: text.trim() }) : api.post(`/conversations/${id}/messages`, { body: text.trim() })),
    { refresh: ['messages', 'conversations'], onSuccess: () => { setText(''); setFile(null); nearEnd.current = true; } },
  );
  const edit = useAction((input: { id: string; body: string }) => api.patch(`/messages/${input.id}`, { body: input.body }), { refresh: ['messages', 'conversations'], onSuccess: () => { setEditing(null); setText(''); } });
  const remove = useAction((messageId: string) => api.delete(`/messages/${messageId}`), { refresh: ['messages', 'conversations'] });

  const submit = () => {
    if (editing) {
      if (text.trim()) edit.mutate({ id: editing, body: text.trim() });
    } else if ((text.trim() || file) && !send.isPending) send.mutate();
  };
  const loadOlder = async () => {
    const box = list.current;
    const before = box?.scrollHeight ?? 0;
    nearEnd.current = false;
    await query.fetchNextPage();
    requestAnimationFrame(() => { if (box) box.scrollTop += box.scrollHeight - before; });
  };
  const readers = (message: Message) => (info?.readBy ?? []).filter((reader) => reader.userId !== message.sender?.id && reader.lastReadAt >= message.createdAt).map((reader) => reader.name);
  const lastOwn = [...messages].reverse().find((message) => message.sender?.id === user.id && !message.deleted);

  if (query.isPending) return <Spinner />;
  if (query.isError) return <QueryView query={query as never}>{() => null}</QueryView>;
  return (
    <section aria-label={conversation?.title ?? 'Conversation'} className="flex min-h-0 min-w-0 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-2.5">
        <Button asChild variant="ghost" size="icon" className="-ml-2 md:hidden"><Link to="/messages" aria-label="All conversations"><ArrowLeft /></Link></Button>
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{conversation?.title ?? 'Conversation'}</h2>
          <p className="text-xs text-muted">{conversation?.project ? <Link to={`/projects/${conversation.project.id}`} className="hover:underline">Project chat, open project</Link> : conversation?.person && online.has(conversation.person.id) ? 'Online' : 'Offline'}</p>
        </div>
      </header>
      <div ref={list} onScroll={({ currentTarget: box }) => { nearEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80; }} className="flex-1 space-y-1 overflow-y-auto px-4 py-4" role="log" aria-label="Messages" tabIndex={0}>
        {query.hasNextPage && <div className="pb-3 text-center"><Button variant="outline" size="sm" loading={query.isFetchingNextPage} onClick={() => void loadOlder()}>Load older messages</Button></div>}
        {messages.length === 0 && <EmptyState icon={MessageSquare} title="No messages yet">{info?.canSend ? 'Write the first one.' : undefined}</EmptyState>}
        {messages.map((message, index) => {
          const previous = messages[index - 1];
          const day = localDay(new Date(message.createdAt));
          const newDay = !previous || localDay(new Date(previous.createdAt)) !== day;
          const grouped = !newDay && previous.sender?.id === message.sender?.id && Date.parse(message.createdAt) - Date.parse(previous.createdAt) < 5 * 60_000;
          const own = message.sender?.id === user.id;
          const canEdit = own && info?.canSend && Date.now() - Date.parse(message.createdAt) < 3_600_000;
          const seen = message === lastOwn ? readers(message) : [];
          return (
            <div key={message.id}>
              {newDay && <div className="my-4 flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{day === localDay() ? 'Today' : formatDay(day)}</div>}
              <div className={cn('group relative -mx-2 flex gap-3 rounded-md px-2 py-0.5 hover:bg-ink/3', !grouped && 'mt-3')}>
                <div className="w-8 shrink-0">{!grouped && <Avatar person={message.sender} size={32} />}</div>
                <div className="min-w-0 flex-1 text-sm">
                  {!grouped && <div><span className="font-semibold">{message.sender?.name ?? 'Former member'}</span> <time className="text-xs text-muted" dateTime={message.createdAt}>{formatTime(message.createdAt)}</time></div>}
                  {message.deleted ? <p className="text-muted italic">Message deleted</p> : message.body && <p className="break-words whitespace-pre-line">{message.body}{message.editedAt && <span className="text-xs text-muted"> (edited)</span>}</p>}
                  {message.attachments.map((item) => <a key={item.id} href={fileUrl(item.id)} download className="mt-1 inline-flex max-w-full items-center gap-2 rounded-md border bg-surface px-2.5 py-1.5 hover:bg-rail"><Paperclip className="size-4 shrink-0 text-muted" aria-hidden /><span className="truncate">{item.fileName}</span><span className="text-xs text-muted">{formatBytes(item.sizeBytes)}</span></a>)}
                  {seen.length > 0 && <p className="text-xs text-muted">Seen by {seen.slice(0, 3).join(', ')}{seen.length > 3 && ` and ${seen.length - 3} more`}</p>}
                </div>
                {!message.deleted && (own || info?.canModerate) && (
                  <div className="absolute -top-2 right-2 flex rounded-md border bg-surface opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                    {canEdit && message.body && <Button variant="ghost" size="icon" className="size-7" aria-label="Edit message" onClick={() => { setEditing(message.id); setText(message.body); setFile(null); }}><Pencil /></Button>}
                    <Button variant="ghost" size="icon" className="size-7" aria-label="Delete message" onClick={() => remove.mutate(message.id)}><Trash2 /></Button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="h-5 px-4 text-xs text-muted" aria-live="polite">{Object.values(typing).length > 0 && `${Object.values(typing).join(', ')} ${Object.values(typing).length === 1 ? 'is' : 'are'} typing…`}</p>
      {info?.canSend ? (
        <form className="border-t p-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
          {(file || editing) && <div className="mb-2 flex items-center gap-2 text-[0.8125rem] text-muted"><span className="truncate">{file ? `Attached: ${file.name}` : 'Editing your message'}</span><button type="button" className="font-medium underline" onClick={() => { setFile(null); if (editing) { setEditing(null); setText(''); } }}>Cancel</button></div>}
          <div className="flex items-end gap-2">
            <input ref={fileInput} type="file" hidden onChange={(event) => { setFile(event.target.files?.[0] ?? null); event.target.value = ''; }} />
            <Button variant="ghost" size="icon" aria-label="Attach a file" disabled={editing !== null} onClick={() => fileInput.current?.click()}><Paperclip /></Button>
            <Textarea
              aria-label="Message"
              placeholder="Write a message"
              rows={1}
              maxLength={5000}
              className="field-sizing-content max-h-40 min-h-9"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                if (Date.now() - lastTyping.current > 2000) { lastTyping.current = Date.now(); socket?.emit('typing', id); }
              }}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }}
            />
            <Button type="submit" size="icon" aria-label={editing ? 'Save message' : 'Send message'} loading={send.isPending || edit.isPending} disabled={!text.trim() && !file}>{!(send.isPending || edit.isPending) && <SendHorizontal />}</Button>
          </div>
        </form>
      ) : <p className="border-t p-4 text-center text-sm text-muted">You can read this conversation but not write in it.</p>}
    </section>
  );
}
