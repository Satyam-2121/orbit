import React, { useEffect, useState, useRef, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  PanelLeft,
  Plus,
  Search,
  MessageSquare,
  MessageCircle,
  Code2,
  SquareTerminal,
  Ellipsis,
  Pin,
  PinOff,
  Trash2,
  Pencil,
  ChevronDown,
  ChevronRight,
  Paperclip,
  Send,
  Square,
  Check,
  X,
  RotateCw,
  Lightbulb,
  FileText,
  Bug,
  FileCode2,
  Keyboard,
  Download,
  MessageCircleDashed,
  SlidersHorizontal,
  Menu,
  BookOpen,
  ExternalLink,
  Archive,
  Settings,
  Split,
  Cloud,
  Monitor,
  Plug,
  ArrowUpRight,
  FolderCode,
} from 'lucide-react';
import Markdown from 'react-markdown';
import gfm from 'remark-gfm';
import Planet from './Planet';
import Workspace, { highlight, CopyBtn, openFiles, saveFile, type Patch } from './Workspace';
import {
  type Thread,
  type Msg,
  type Files,
  type Model,
  type Attachment,
  local,
  router,
  chromeModel,
  uid,
  title,
  samples,
  starterFiles,
  generate,
} from './core';
import './style.css';

const ORBIT = 'orbit-v1-';
const read = <T,>(key: string, init: T): T => {
  try {
    return JSON.parse(localStorage.getItem(ORBIT + key) ?? 'null') ?? init;
  } catch {
    return init;
  }
};
const isSmall = () => matchMedia('(max-width: 820px)').matches;
const suggestions = [
  {
    label: 'Write code',
    icon: Code2,
    cls: 'purple',
    text: 'Write a Go HTTP server with a health endpoint',
  },
  { label: 'Debug', icon: Bug, cls: 'peach', text: 'Debug a slow API endpoint step by step' },
  {
    label: 'Brainstorm',
    icon: Lightbulb,
    cls: 'yellow',
    text: 'Brainstorm three developer project ideas',
  },
  { label: 'Summarize', icon: FileText, cls: 'mint', text: 'Summarize this text:\n' },
];
const codeSuggestions = [
  {
    label: 'Review file',
    icon: Search,
    cls: 'purple',
    text: 'Review the active file for bugs and improvements',
  },
  { label: 'Add reset', icon: RotateCw, cls: 'mint', text: 'Add a reset button to the counter' },
  { label: 'Style', icon: SlidersHorizontal, cls: 'peach', text: 'Change the background color to blue' },
];
const groups = [
  ['New chat', '⇧ ⌘ O'],
  ['Search chats', '⌘ K'],
  ['Toggle sidebar', '⌘ B'],
  ['Send message', 'Enter'],
  ['New line', '⇧ Enter'],
  ['Stop or close', 'Esc'],
];
const official = 'https://openrouter.ai/api/v1';
const friendly = (error: unknown) => (error instanceof Error ? error.message : String(error));
function Dialog({
  name,
  children,
  close,
}: {
  name: string;
  children: React.ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-label={name}
    >
      <div className="modalContent">
        <header>
          <h2>{name}</h2>
          <button aria-label="Close" title="Close" className="icon" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
function Body({ text, onCode }: { text: string; onCode: (body: string, lang: string) => void }) {
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[gfm]}
        components={{
          a: (props) => (
            <a href={props.href} target="_blank" rel="noreferrer">
              {props.children}
            </a>
          ),
          img: (props) => <i>{props.alt || 'Image'}</i>,
          pre({ children }) {
            const el = React.Children.toArray(children)[0] as React.ReactElement<{
              children: string;
              className?: string;
            }>;
            const raw = String(el.props.children).replace(/\n$/, ''),
              lang = el.props.className?.split('-')[1] || 'text';
            return (
              <div className="snippet">
                <div className="snippetTop">
                  <span>{lang}</span>
                  <div className="spacer" />
                  <button onClick={() => onCode(raw, lang)}>
                    <FileCode2 />
                    Open in Code
                  </button>
                  <CopyBtn text={raw} />
                </div>
                <pre>{highlight(raw, lang)}</pre>
              </div>
            );
          },
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
function App() {
  const [threads, setThreads] = useState<Thread[]>(() => read('threads', samples()));
  const [id, setId] = useState<string>(''),
    [temp, setTemp] = useState<Thread>(),
    [draft, setDraft] = useState('');
  const [attach, setAttach] = useState<Attachment[]>([]),
    [collapsed, setCollapsed] = useState(isSmall);
  const [code, setCode] = useState(false),
    [mobileEditor, setMobileEditor] = useState(false);
  const [files, setFiles] = useState<Files>(() => read('files', starterFiles)),
    [active, setActive] = useState(() => Object.keys(files)[0] ?? '');
  const [patch, setPatch] = useState<Patch>();
  const [model, setModel] = useState(local),
    [backends, setBackends] = useState<Model[]>([]),
    [online, setOnline] = useState<Model[]>([]);
  const [canInstall, setCanInstall] = useState(false),
    [install, setInstall] = useState(''),
    [localHost, setLocalHost] = useState(false);
  const installRef = useRef<AbortController | null>(null);
  const connectRef = useRef<AbortController | null>(null);
  const [key, setKey] = useState(''),
    [pendingKey, setPendingKey] = useState(''),
    [keyStatus, setKeyStatus] = useState(''),
    [custom, setCustom] = useState('');
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState(''),
    [menu, setMenu] = useState(''),
    [dialog, setDialog] = useState('');
  const [target, setTarget] = useState<Thread>(),
    [rename, setRename] = useState(''),
    [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false),
    [status, setStatus] = useState(''),
    [profile, setProfile] = useState(() => read('profile', 'Orbit User'));
  const [tempName, setTempName] = useState('');
  const timer = useRef<number>(0),
    controller = useRef<AbortController | null>(null),
    textBox = useRef<HTMLTextAreaElement>(null),
    bottom = useRef<HTMLDivElement>(null),
    scroller = useRef<HTMLDivElement>(null),
    stick = useRef(true),
    upload = useRef<HTMLInputElement>(null),
    drafts = useRef<Record<string, string>>({});
  const [partial, setPartial] = useState('');
  const current = temp ?? threads.find((t) => t.id === id);
  const messages = current?.messages ?? [],
    empty = messages.length === 0;
  const options = code
    ? codeSuggestions.filter((_, i) => !i || files[active]?.includes('++value'))
    : suggestions;
  const models = [local, ...backends, ...online];
  const show = (msg: string) => {
    setToast(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 3500);
  };
  const open = (s: string) => {
    setMenu('');
    setSearch('');
    setKeyStatus('');
    setDialog(s);
    setPendingKey('');
    setTempName(profile);
  };
  const close = () => {
    connectRef.current?.abort();
    installRef.current?.abort();
    setInstall('');
    setMenu('');
    setDialog('');
    setPendingKey('');
  };
  const store = (key: string, value: unknown) => {
    try {
      localStorage.setItem(ORBIT + key, JSON.stringify(value));
    } catch {
      setStatus('Storage is full or unavailable. Export your work before closing.');
    }
  };
  useEffect(() => {
    store('threads', threads);
  }, [threads]);
  useEffect(() => {
    store('files', files);
  }, [files]);
  useEffect(() => {
    store('profile', profile);
  }, [profile]);
  useEffect(() => {
    async function check() {
      const discovered: Model[] = [];
      try {
        const lm = (window as any).LanguageModel;
        if (lm) {
          const state = await lm.availability();
          if (state === 'available') discovered.push(chromeModel);
          else if (state === 'downloadable' || state === 'downloading') setCanInstall(true);
        }
      } catch {}
      if (['127.0.0.1', 'localhost'].includes(location.hostname)) {
        try {
          const res = await fetch('/api/models', { headers: { 'X-Orbit': 'local' } });
          if (res.ok && res.headers.get('Content-Type')?.includes('application/json')) {
            discovered.push(...(await res.json()).models);
            setLocalHost(true);
          }
        } catch {}
      }
      setBackends(discovered);
    }
    check();
  }, []);
  useLayoutEffect(() => {
    if (textBox.current) {
      const el = textBox.current;
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 188) + 'px';
    }
  }, [draft, empty, code]);
  useEffect(() => {
    if (stick.current) bottom.current?.scrollIntoView({ block: 'end' });
  }, [partial, id, messages.length, code, mobileEditor, busy]);
  useEffect(() => {
    if (!empty) document.title = (current?.title || 'Chat') + ' · Orbit';
    else document.title = 'Orbit — Chat & Code';
  }, [current?.title, empty]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        if (dialog) return;
        if (menu) close();
        else if (isSmall() && !collapsed) setCollapsed(true);
        else if (busy) controller.current?.abort();
        else setMobileEditor(false);
        return;
      }
      if (dialog || !mod) return;
      const k = e.key.toLowerCase();
      if (k === 'k') {
        e.preventDefault();
        open('Search chats');
      }
      if (k === 'b') {
        e.preventDefault();
        setCollapsed((v) => !v);
      }
      if (k === 'o' && e.shiftKey) {
        e.preventDefault();
        select('');
      }
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  });
  function select(next: string, temporary = false) {
    if (busy) {
      show('Stop this response before switching chats.');
      return;
    }
    if (!temp) drafts.current[id] = draft;
    if (next === '') delete drafts.current[''];
    setDraft(temporary ? '' : (drafts.current[next] ?? ''));
    setAttach([]);
    setTemp(temporary ? { id: uid(), title: 'Temporary chat', updated: 0, messages: [] } : undefined);
    setId(next);
    close();
    setMobileEditor(false);
    stick.current = true;
    if (isSmall()) setCollapsed(true);
    else setTimeout(() => textBox.current?.focus(), 30);
  }
  function toggleCode(on: boolean) {
    setMenu('');
    setCode(on);
    setMobileEditor(on);
    if (on && window.innerWidth < 1200) setCollapsed(true);
  }
  function update(t: Thread, temporary: boolean) {
    if (temporary) setTemp(t);
    else setThreads((prev) => [t, ...prev.filter((i) => i.id !== t.id)]);
  }
  async function send(retry = false) {
    if (busy) return;
    const input = draft.trim() || (attach.length ? 'Review the attached files' : '');
    if (!retry && !input) return;
    if (!retry && input.startsWith('/')) {
      const f = options.find((i) => i.label.toLowerCase().startsWith(input.slice(1).toLowerCase()));
      if (f) {
        prefill(f.text);
        return;
      }
    }
    if (code && patch) {
      show('Apply or discard the pending change before sending another request.');
      setMobileEditor(true);
      return;
    }
    const previous = retry
      ? messages.slice(0, -1)
      : [...messages, { role: 'user' as const, content: input, files: attach }];
    if (previous.at(-1)?.role !== 'user') return;
    const t: Thread = {
      id: current?.id ?? uid(),
      title: current?.title ?? title(input),
      updated: Date.now(),
      star: current?.star,
      messages: previous,
    };
    const chosen = code && active ? { name: active, body: files[active] } : undefined;
    const ctr = new AbortController();
    controller.current = ctr;
    setBusy(true);
    setMenu('');
    setPartial('');
    stick.current = true;
    if (!retry) {
      setDraft('');
      setAttach([]);
      delete drafts.current[id];
    }
    if (!temp) setId(t.id);
    update(t, !!temp);
    let content = '',
      err = '',
      stopped = false,
      usage = 0;
    try {
      usage = await generate(
        model,
        previous,
        chosen,
        key,
        ctr.signal,
        (chunk) => {
          content += chunk;
          setPartial(content);
        },
        retry ? 1 : 0,
      );
      ctr.signal.throwIfAborted();
      if (!content.trim()) throw Error('No text came back. Try a different model.');
      if (chosen) {
        const block = content.match(/```[^\n]*\n([\s\S]*?)\n```/);
        if (
          block &&
          block[1] !== chosen.body &&
          !/^(?:review|explain|analyze|inspect)\b/i.test(previous.at(-1)!.content)
        ) {
          setPatch({ name: chosen.name, body: block[1], base: chosen.body });
          setMobileEditor(true);
        }
      }
    } catch (e) {
      if (ctr.signal.aborted) stopped = true;
      else err = friendly(e).slice(0, 300);
    }
    update(
      {
        ...t,
        messages: [
          ...previous,
          { role: 'assistant', content, model: model.name, error: err, stopped, usage },
        ],
      },
      !!temp,
    );
    setBusy(false);
    setPartial('');
    controller.current = null;
  }
  function prefill(s: string) {
    setMenu('');
    setDraft(s);
    setTimeout(() => {
      textBox.current?.focus();
      textBox.current?.setSelectionRange(s.length, s.length);
    }, 20);
  }
  function loadCode(raw: string, lang: string) {
    if (patch) {
      toggleCode(true);
      show('Apply or discard your current change first.');
      return;
    }
    const safe = lang.toLowerCase().replace(/[^\w]/g, '').slice(0, 12) || 'txt';
    const suffix =
      (
        { javascript: 'js', typescript: 'ts', python: 'py', bash: 'sh', text: 'txt' } as Record<
          string,
          string
        >
      )[safe] ?? safe;
    let name = Object.keys(files).find((f) => files[f] === raw);
    if (!name) {
      const base = suffix === 'html' ? 'index' : 'main';
      let j = 0;
      name = base + '.' + suffix;
      while (Object.hasOwn(files, name)) name = base + '-' + ++j + '.' + suffix;
      setFiles({ ...files, [name]: raw });
    }
    setActive(name);
    toggleCode(true);
  }
  function exportThread(t: Thread) {
    saveFile(
      t.title.replace(/[^\w -]/g, '').slice(0, 60) + '.md',
      '# ' +
        t.title +
        '\n\n' +
        t.messages
          .map(
            (m) =>
              '## ' +
              (m.role === 'user' ? 'You' : m.model) +
              '\n\n' +
              m.content +
              (m.files ?? []).map((f) => '\n\n' + f.name + '\n\n' + f.body).join(''),
          )
          .join('\n\n'),
    );
    close();
  }
  function threadRow(t: Thread) {
    return (
      <div className={'thread' + (id === t.id && !temp ? ' selected' : '')} key={t.id}>
        <button className="threadlink" onClick={() => select(t.id)} title={t.title}>
          {t.star ? <Pin /> : <MessageSquare />}
          <span>{t.title}</span>
        </button>
        <button
          className="icon dots"
          aria-label={'Options for ' + t.title}
          onClick={() => {
            setTarget(t);
            setRename(t.title);
            open('Chat options');
          }}
        >
          <Ellipsis />
        </button>
      </div>
    );
  }
  async function enableLocal() {
    const ctr = new AbortController();
    installRef.current = ctr;
    setInstall('Preparing local model…');
    try {
      const lm = (window as any).LanguageModel;
      const session = await lm.create({
        signal: ctr.signal,
        monitor: (m: EventTarget) =>
          m.addEventListener('downloadprogress', (ev: any) => {
            if (!ctr.signal.aborted) setInstall('Downloading ' + Math.round(100 * ev.loaded) + '%');
          }),
      });
      session.destroy();
      if (!ctr.signal.aborted) {
        setBackends((b) => [chromeModel, ...b.filter((x) => x.via !== 'browser')]);
        setCanInstall(false);
        choose(chromeModel);
        close();
      }
    } catch (err) {
      if (!ctr.signal.aborted) setInstall('Could not prepare model. ' + friendly(err));
    }
  }
  async function connect() {
    if (!pendingKey.trim()) return;
    const ctr = new AbortController();
    connectRef.current = ctr;
    setKeyStatus('Checking key…');
    try {
      const token = pendingKey.trim();
      const check = await fetch(official + '/key', {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.any([ctr.signal, AbortSignal.timeout(15000)]),
      });
      if (!check.ok) throw Error('Unable to verify this key. Check it and try again.');
      const found: Model[] = [router];
      try {
        const catalog = await (
          await fetch(official + '/models', {
            signal: AbortSignal.any([ctr.signal, AbortSignal.timeout(9000)]),
          })
        ).json();
        for (const m of catalog.data)
          if (m.id !== router.id && m.architecture?.output_modalities?.includes('text') !== false)
            found.push({ id: m.id, name: m.name ?? m.id, via: 'router' });
      } catch {}
      if (ctr.signal.aborted) return;
      setKey(token);
      setPendingKey('');
      setOnline(found);
      setModel(router);
      setKeyStatus('');
      setDialog('');
      setFilter('');
      setMenu('models');
    } catch (e) {
      if (!ctr.signal.aborted) setKeyStatus(friendly(e));
    }
  }
  function choose(m: Model) {
    setModel(m);
    setMenu('');
    setFilter('');
    textBox.current?.focus();
  }
  const visibleModels = models
    .filter((m) => (m.name + ' ' + m.id).toLowerCase().includes(filter.toLowerCase()))
    .slice(0, 65);
  const filtered = threads.filter((t) =>
    (t.title + ' ' + t.messages.map((m) => m.content).join(' '))
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const initials = profile
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  const activeList = threads.filter((t) => !t.star && !t.sample);
  const examples = threads.filter((t) => t.sample && !t.star);
  const pinned = threads.filter((t) => t.star);
  const layout = [
    'layout',
    collapsed ? 'collapsed' : '',
    code ? 'coding' : '',
    mobileEditor ? 'editing' : '',
  ].join(' ');
  return (
    <div className={layout}>
      {!collapsed && <div className="overlay" onClick={() => setCollapsed(true)} />}
      <aside>
        <div className="brand">
          <img src="/logo.svg" alt="" />
          <strong>Orbit</strong>
          <div className="spacer" />
          <button
            className="icon"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            onClick={() => setCollapsed(true)}
          >
            <PanelLeft />
          </button>
        </div>
        <div className="nav">
          <button className="newchat" onClick={() => select('')}>
            <Plus />
            New chat<kbd>⇧ ⌘ O</kbd>
          </button>
          <button className="search" onClick={() => open('Search chats')}>
            <Search />
            Search chats<kbd>⌘ K</kbd>
          </button>
        </div>
        <div className="history">
          {pinned.length > 0 && (
            <>
              <h4>Pinned</h4>
              {pinned.map(threadRow)}
            </>
          )}
          {activeList.length > 0 && (
            <>
              <h4>Recent</h4>
              {activeList.map(threadRow)}
            </>
          )}
          {examples.length > 0 && (
            <>
              <h4>Starter chats</h4>
              {examples.map(threadRow)}
            </>
          )}
          {!threads.length && <p>New conversations will appear here.</p>}
        </div>
        <div className="profile">
          <button onClick={() => open('Settings')} aria-label="Settings">
            <span className="avatar">{initials}</span>
            <div>
              <b>{profile}</b>
              <small>
                {model.via === 'demo'
                  ? 'Local workspace'
                  : model.via === 'router'
                    ? 'OpenRouter'
                    : 'Local connection'}
              </small>
            </div>
            <Settings />
          </button>
        </div>
      </aside>
      <main>
        <div className="topbar">
          {collapsed && (
            <button
              className="icon"
              title="Open sidebar"
              aria-label="Open sidebar"
              onClick={() => setCollapsed(false)}
            >
              {isSmall() ? <Menu /> : <PanelLeft />}
            </button>
          )}
          <div className="modes">
            <button aria-pressed={!code} onClick={() => toggleCode(false)}>
              <MessageCircle />
              Chat
            </button>
            <button aria-pressed={code} onClick={() => toggleCode(true)}>
              <Code2 />
              Code
            </button>
          </div>
          <div className="spacer" />
          <button
            title="New chat"
            aria-label="New chat"
            className="icon quicknew"
            onClick={() => select('')}
          >
            <Plus />
          </button>
          <button
            title="Keyboard shortcuts"
            aria-label="Keyboard shortcuts"
            className="icon shortcut"
            onClick={() => open('Keyboard shortcuts')}
          >
            <Keyboard />
          </button>
          <button
            title={temp ? 'Leave temporary chat' : 'Temporary chat'}
            className={'icon temp ' + (temp ? 'accent' : '')}
            aria-label="Temporary chat"
            onClick={() => {
              if (temp && messages.length) open('Leave temporary chat?');
              else select('', !temp);
            }}
          >
            <MessageCircleDashed />
          </button>
          <button
            className="icon"
            title="Settings"
            aria-label="Open settings"
            onClick={() => open('Settings')}
          >
            <SlidersHorizontal />
          </button>
        </div>
        <div className="split">
          <section className={'conversation ' + (empty ? 'home' : 'active')}>
            {empty ? (
              <div className="stage">
                {code ? (
                  <div className="codeWelcome">
                    <div className="fileSymbol">
                      <SquareTerminal />
                    </div>
                    <h2>Work on {active || 'a new file'}</h2>
                    <p>
                      {active
                        ? 'Ask about this file or request an edit. You can review the diff before applying it.'
                        : 'Open the editor to create or import your first file.'}
                    </p>
                  </div>
                ) : (
                  <>
                    <Planet />
                    <h1>
                      {temp ? (
                        <>
                          Temporary <em>chat</em>
                        </>
                      ) : (
                        <>
                          What can we build <em>today?</em>
                        </>
                      )}
                    </h1>
                  </>
                )}
              </div>
            ) : (
              <div
                className="feed"
                ref={scroller}
                onScroll={(e) => {
                  const s = e.currentTarget;
                  stick.current = s.scrollHeight - s.scrollTop - s.clientHeight < 95;
                }}
              >
                <div className="transcript">
                  {current?.sample && (
                    <div className="exampleNote">
                      <BookOpen /> Starter chat
                    </div>
                  )}
                  {messages.map((m, i) =>
                    m.role === 'user' ? (
                      <div className="userRow" key={i}>
                        <div className="bubble">
                          {m.files?.map((f) => (
                            <div className="attached" key={f.name}>
                              <Paperclip />
                              {f.name}
                            </div>
                          ))}
                          {m.content}
                        </div>
                        <div className="messageTools">
                          {i === messages.length - 2 && !busy && (
                            <button
                              className="icon"
                              title="Use this prompt again"
                              onClick={() => {
                                prefill(m.content);
                                setAttach(m.files ?? []);
                              }}
                            >
                              <Pencil />
                            </button>
                          )}
                          <CopyBtn text={m.content} />
                        </div>
                      </div>
                    ) : (
                      <div className="assistant" key={i}>
                        <div className="by">
                          <img src="/logo.svg" alt="" />
                          {m.model}
                        </div>
                        <Body text={m.content} onCode={loadCode} />
                        {m.error && <div className="error">{m.error}</div>}
                        {m.stopped && <p className="muted">Response stopped</p>}
                        <div className="messageTools">
                          <CopyBtn text={m.content} />
                          {i === messages.length - 1 && !busy && (
                            <button title="Retry" className="icon" onClick={() => send(true)}>
                              <RotateCw />
                            </button>
                          )}
                          <button
                            className="icon"
                            title="Branch from here"
                            onClick={() => {
                              if (busy) return;
                              const branch = {
                                id: uid(),
                                title: 'Branch · ' + current!.title,
                                messages: messages.slice(0, i + 1),
                                updated: Date.now(),
                              };
                              update(branch, !!temp);
                              if (!temp) setId(branch.id);
                              show('New branch created');
                            }}
                          >
                            <Split />
                          </button>
                          {!!m.usage && <small>{m.usage} tokens</small>}
                        </div>
                      </div>
                    ),
                  )}
                  {busy && (
                    <div className="assistant">
                      <div className="by">
                        <img src="/logo.svg" alt="" />
                        {model.name}
                      </div>
                      {partial ? (
                        <Body text={partial} onCode={loadCode} />
                      ) : (
                        <div className="typing">
                          <i />
                          <i />
                          <i />
                        </div>
                      )}
                    </div>
                  )}
                  <div ref={bottom} />
                </div>
              </div>
            )}
            <div className="writer">
              {code && active && (
                <button
                  className="context"
                  onClick={() => {
                    setMobileEditor(true);
                    if (!isSmall())
                      document.querySelector<HTMLTextAreaElement>('.editor textarea')?.focus();
                  }}
                >
                  <FolderCode />
                  {active}
                  {patch ? ' · Review changes' : ''}
                </button>
              )}
              <div className="composer">
                {attach.length > 0 && (
                  <div className="chips">
                    {attach.map((f, i) => (
                      <button
                        className="attached"
                        key={i}
                        onClick={() => setAttach(attach.filter((_, n) => n !== i))}
                      >
                        <Paperclip />
                        {f.name}
                        <X />
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  rows={1}
                  ref={textBox}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={code ? 'Ask about your code…' : 'Ask anything, or type / for commands'}
                  aria-label="Message Orbit"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send();
                    }
                  }}
                />
                <div className="controls">
                  <button
                    className="icon clip"
                    aria-label="Attach files"
                    title="Attach text or code files"
                    onClick={() => upload.current?.click()}
                  >
                    <Paperclip />
                  </button>
                  <input
                    type="file"
                    ref={upload}
                    multiple
                    hidden
                    onChange={async (e) => {
                      try {
                        const more = await openFiles(e.target.files!);
                        const all = [...attach, ...more];
                        if (all.length > 8 || all.reduce((n, f) => n + f.body.length, 0) > 220000)
                          throw Error('Keep attachments under 220 KB and 8 files.');
                        setAttach(all);
                      } catch (e) {
                        show(friendly(e));
                      } finally {
                        e.target.value = '';
                      }
                    }}
                  />
                  <span className="divider" />
                  <button
                    className="model"
                    title="Switch model"
                    onClick={() => {
                      setMenu(menu === 'models' ? '' : 'models');
                      setFilter('');
                    }}
                    disabled={busy}
                  >
                    {model.via === 'demo' ? (
                      <img src="/logo.svg" alt="" />
                    ) : model.via === 'router' ? (
                      <Cloud />
                    ) : (
                      <Monitor />
                    )}
                    <span>{model.name}</span>
                    <ChevronDown />
                  </button>
                  <div className="spacer" />
                  {busy ? (
                    <button
                      className="send"
                      aria-label="Stop generating"
                      title="Stop"
                      onClick={() => controller.current?.abort()}
                    >
                      <Square size={15} fill="currentColor" />
                    </button>
                  ) : (
                    <button
                      className="send"
                      aria-label="Send message"
                      title="Send message"
                      disabled={!draft.trim() && !attach.length}
                      onClick={() => send()}
                    >
                      <Send />
                    </button>
                  )}
                </div>
                {menu === 'models' && (
                  <>
                    <div className="catch" onClick={close} />
                    <div className="popover models">
                      <div className="popTitle">Choose model</div>
                      {models.length > 5 && (
                        <input
                          autoFocus
                          placeholder="Search models…"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        />
                      )}
                      <div className="scrollChoices">
                        {visibleModels.map((m) => (
                          <button key={m.via + m.id} onClick={() => choose(m)}>
                            {m.via === 'router' ? (
                              <Cloud />
                            ) : m.via === 'demo' ? (
                              <img src="/logo.svg" alt="" />
                            ) : (
                              <Monitor />
                            )}
                            <div>
                              {m.name}
                              <small>
                                {m.via === 'demo'
                                  ? 'Offline examples and text tools'
                                  : m.via === 'router'
                                    ? m.id
                                    : 'On this computer'}
                              </small>
                            </div>
                            {model.id === m.id && <Check />}
                          </button>
                        ))}
                        {!visibleModels.length && <p>No matching models</p>}
                      </div>
                      <hr />
                      <button className="accent" onClick={() => open('Connect a model')}>
                        <Plug />
                        {key ? 'Manage OpenRouter' : 'Connect a model'}
                      </button>
                    </div>
                  </>
                )}
                {draft.startsWith('/') && !draft.includes('\n') && (
                  <div className="popover commands">
                    {options
                      .filter((s) => s.label.toLowerCase().startsWith(draft.slice(1).toLowerCase()))
                      .map((s) => (
                        <button key={s.label} onClick={() => prefill(s.text)}>
                          <s.icon />
                          {s.label}
                        </button>
                      ))}
                  </div>
                )}
              </div>
              {empty && !temp && (
                <div className="suggestions">
                  {options.map((s) => (
                    <button key={s.label} onClick={() => prefill(s.text)}>
                      <s.icon className={s.cls} />
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              {empty && temp && (
                <p className="privateNote">This conversation won’t be saved to history.</p>
              )}
            </div>
            <div className="foot">
              {status ||
                (temp ? (
                  'Temporary chat · History off'
                ) : model.via === 'demo' ? (
                  <>
                    Demo mode<span>·</span>
                    <button onClick={() => open('Connect a model')}>Connect a model</button>
                  </>
                ) : (
                  <>
                    Chats saved on this browser<span>·</span>
                    <button onClick={() => open('Settings')}>Settings</button>
                  </>
                ))}
            </div>
          </section>
          {code && (
            <Workspace
              files={files}
              setFiles={setFiles}
              active={active}
              setActive={setActive}
              patch={patch}
              setPatch={setPatch}
              notify={show}
              back={() => (isSmall() ? setMobileEditor(false) : toggleCode(false))}
            />
          )}
        </div>
      </main>

      {dialog && (
        <Dialog name={dialog} close={close}>
          {dialog === 'Search chats' && (
            <>
              <input
                autoFocus
                placeholder="Search titles and messages…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filtered[0]) select(filtered[0].id);
                }}
              />
              <div className="results">
                {filtered.map((t) => (
                  <button key={t.id} onClick={() => select(t.id)}>
                    <MessageSquare />
                    {t.title}
                  </button>
                ))}
                {!filtered.length && <p>No chats found.</p>}
              </div>
            </>
          )}
          {dialog === 'Keyboard shortcuts' &&
            groups.map(([item, k]) => (
              <div className="keyline" key={item}>
                {item}
                <kbd>{k}</kbd>
              </div>
            ))}
          {dialog === 'Leave temporary chat?' && (
            <>
              <p>
                This will discard the temporary conversation. Files you’ve saved in Code stay on this
                device.
              </p>
              <div className="actions">
                <button onClick={close}>Cancel</button>
                <button className="primary" onClick={() => select('')}>
                  Leave chat
                </button>
              </div>
            </>
          )}
          {dialog === 'Chat options' && target && (
            <>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (rename.trim()) {
                    setThreads(
                      threads.map((t) => (t.id === target.id ? { ...t, title: rename.trim() } : t)),
                    );
                    close();
                  }
                }}
              >
                <input value={rename} onChange={(e) => setRename(e.target.value)} maxLength={90} />
                <button className="primary" disabled={busy || !rename.trim()}>
                  Rename
                </button>
              </form>
              <div className="results">
                <button
                  disabled={busy}
                  onClick={() => {
                    setThreads(threads.map((t) => (t.id === target.id ? { ...t, star: !t.star } : t)));
                    close();
                  }}
                >
                  {target.star ? <PinOff /> : <Pin />}
                  {target.star ? 'Unpin' : 'Pin'} chat
                </button>
                <button onClick={() => exportThread(target)}>
                  <Download />
                  Export Markdown
                </button>
                <button disabled={busy} className="danger" onClick={() => open('Delete chat?')}>
                  <Trash2 />
                  Delete chat
                </button>
              </div>
            </>
          )}
          {dialog === 'Delete chat?' && target && (
            <>
              <p>This will remove “{target.title}” from this browser.</p>
              <div className="actions">
                <button onClick={close}>Cancel</button>
                <button
                  className="dangerBtn"
                  onClick={() => {
                    setThreads(threads.filter((t) => t.id !== target.id));
                    if (id === target.id) select('');
                    close();
                  }}
                >
                  Delete
                </button>
              </div>
            </>
          )}
          {dialog === 'Settings' && (
            <>
              <label>Display name</label>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (tempName.trim()) {
                    setProfile(tempName.trim());
                    close();
                  }
                }}
              >
                <input value={tempName} onChange={(e) => setTempName(e.target.value)} maxLength={44} />
                <button className="primary" disabled={!tempName.trim()}>
                  Save
                </button>
              </form>
              <div className="results">
                <button onClick={() => open('Connect a model')}>
                  <Plug />
                  {key ? 'Manage OpenRouter' : 'Connect a model'}
                  <div className="spacer" />
                  <ChevronRight />
                </button>
                <button onClick={() => open('Keyboard shortcuts')}>
                  <Keyboard />
                  Keyboard shortcuts
                </button>
                <button
                  onClick={() => {
                    saveFile('orbit-export.json', JSON.stringify({ threads, files }, null, 2));
                    close();
                  }}
                >
                  <Download />
                  Export chats and files (JSON)
                </button>
                {!localHost && (
                  <a href="/orbit-source.zip" download>
                    <Archive />
                    Download source and Go server
                  </a>
                )}
                <button disabled={busy} className="danger" onClick={() => open('Clear history?')}>
                  <Trash2 />
                  Clear chat history
                </button>
              </div>
              <p>
                Chat history and workspace files are saved in this browser. Temporary chats are excluded.
                The JSON export is for reference; it cannot restore this browser profile.
                Demo mode uses offline examples and simple text tools.
              </p>
            </>
          )}
          {dialog === 'Clear history?' && (
            <>
              <p>
                Remove all chats, including pinned and starter chats? Your editor files will be kept.
                There is no import or undo for cleared chat history.
              </p>
              <div className="actions">
                <button onClick={close}>Cancel</button>
                <button
                  className="dangerBtn"
                  onClick={() => {
                    setThreads([]);
                    drafts.current = {};
                    select('');
                    close();
                  }}
                >
                  Clear history
                </button>
              </div>
            </>
          )}
          {dialog === 'Connect a model' && (
            <>
              {canInstall && (
                <>
                  <h3>On this device</h3>
                  <p>
                    Chrome can download Gemini Nano for local replies. The download may take several GB
                    of storage.
                  </p>
                  <button
                    className="primary"
                    disabled={!!install && !install.startsWith('Could')}
                    onClick={enableLocal}
                  >
                    Download Gemini Nano
                  </button>
                  {install && <p role="status">{install}</p>}
                  <hr />
                </>
              )}
              {backends.length > 0 && (
                <div className="results">
                  {backends.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => {
                        choose(b);
                        close();
                      }}
                    >
                      <Monitor />
                      {b.name}
                    </button>
                  ))}
                </div>
              )}
              <p>
                Use an{' '}
                <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">
                  OpenRouter key <ExternalLink size={13} />
                </a>{' '}
                to choose from GPT, Claude, Gemini and other models. Your key stays in memory until you
                reload or disconnect.
              </p>
              {!key ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    connect();
                  }}
                >
                  <label htmlFor="key">OpenRouter API key</label>
                  <input
                    autoComplete="off"
                    autoFocus
                    type="password"
                    placeholder="sk-or-…"
                    id="key"
                    value={pendingKey}
                    onChange={(e) => {
                      setPendingKey(e.target.value);
                      setKeyStatus('');
                    }}
                  />
                  {keyStatus && <p role="status">{keyStatus}</p>}
                  <div className="actions">
                    <button onClick={close} type="button">
                      Cancel
                    </button>
                    <button
                      className="primary"
                      disabled={!pendingKey.trim() || keyStatus === 'Checking key…'}
                    >
                      Connect
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (custom.trim()) {
                        const m: Model = { id: custom.trim(), name: custom.trim(), via: 'router' };
                        setOnline([m, ...online.filter((a) => a.id !== m.id)]);
                        choose(m);
                        setCustom('');
                        close();
                      }
                    }}
                  >
                    <input
                      placeholder="Custom provider/model ID"
                      value={custom}
                      onChange={(e) => setCustom(e.target.value)}
                    />
                    <button className="primary">Use model</button>
                  </form>
                  <div className="actions">
                    <button
                      className="danger"
                      onClick={() => {
                        setKey('');
                        setOnline([]);
                        setModel(local);
                        close();
                      }}
                    >
                      Disconnect
                    </button>
                    <button
                      className="primary"
                      onClick={() => {
                        close();
                        setMenu('models');
                        setFilter('');
                      }}
                    >
                      Models
                    </button>
                  </div>
                </>
              )}
              <p>
                Connected requests send recent messages, attachments and the active Code file to the
                selected provider via OpenRouter. Provider charges may apply.
              </p>
              {localHost ? (
                <p>
                  Go server connected. Restart the server after installing a model in Ollama or enabling
                  the Codex CLI.
                </p>
              ) : (
                <>
                  <hr />
                  <div className="results">
                    <a href="/orbit-source.zip" download>
                      <Download />
                      Run locally with Go, Ollama or Codex
                    </a>
                  </div>
                </>
              )}
            </>
          )}
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
