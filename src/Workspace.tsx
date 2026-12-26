import React, { useState, useRef, useEffect } from 'react';
import {
  FileCode2,
  FilePlus2,
  Download,
  X,
  ChevronDown,
  Eye,
  Code2,
  Check,
  Trash2,
  Upload,
  Copy,
  Undo2,
  Files as FilesIcon,
  FileDiff,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { diffLines } from 'diff';
import Prism from 'prismjs';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-go';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-bash';
import { strToU8, zipSync } from 'fflate';
import { type Files, validName, type Attachment } from './core';

export const ext = (file: string) => file.split('.').at(-1)?.toLowerCase() ?? '';
const alias: Record<string, string> = {
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  sh: 'bash',
  htm: 'html',
};
export function highlight(text: string, language: string) {
  const lng = alias[language] || language;
  const grammar =
    /^[a-z0-9]+$/.test(lng) && Object.hasOwn(Prism.languages, lng) ? Prism.languages[lng] : undefined;
  if (!grammar || typeof grammar !== 'object' || text.length > 40000) return <>{text}</>;
  return <span dangerouslySetInnerHTML={{ __html: Prism.highlight(text, grammar, lng) }} />;
}
export function saveFile(name: string, data: string | Uint8Array) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export async function openFiles(list: FileList): Promise<Attachment[]> {
  const files = Array.from(list);
  if (files.length > 8 || files.reduce((sum, f) => sum + f.size, 0) > 220000)
    throw Error('Select up to 8 text files totaling 220 KB or less.');
  return Promise.all(
    files.map(async (f) => {
      const body = await f.text();
      if (body.includes('\0') || body.includes('\uFFFD'))
        throw Error('Only UTF-8 text and source files are supported.');
      return { name: f.name, body };
    }),
  );
}
export function CopyBtn({ text, label = false }: { text: string; label?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="icon"
      title={copied ? 'Copied' : 'Copy'}
      aria-label={copied ? 'Copied' : 'Copy'}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          window.prompt('Copy this text', text);
        }
      }}
    >
      {copied ? <Check /> : <Copy />}
      {label && (copied ? 'Copied' : 'Copy')}
    </button>
  );
}
export type Patch = { name: string; body: string; base: string | undefined };
type Props = {
  files: Files;
  setFiles: (f: Files) => void;
  active: string;
  setActive: (s: string) => void;
  patch?: Patch;
  setPatch: (p?: Patch) => void;
  notify: (s: string) => void;
  back: () => void;
};
export default function Workspace({
  files,
  setFiles,
  active,
  setActive,
  patch,
  setPatch,
  notify,
  back,
}: Props) {
  const [view, setView] = useState<'edit' | 'preview'>('edit'),
    [wide, setWide] = useState(false);
  const [menu, setMenu] = useState(false),
    [action, setAction] = useState(''),
    [name, setName] = useState('');
  const [undo, setUndo] = useState<Patch>();
  const picker = useRef<HTMLInputElement>(null),
    area = useRef<HTMLTextAreaElement>(null),
    shadow = useRef<HTMLPreElement>(null);
  const curr = patch?.name ?? active;
  const changes = React.useMemo(
    () => (patch ? diffLines(patch.base ?? '', patch.body, { timeout: 200 }) : undefined),
    [patch],
  );
  const code = files[active] ?? '';
  const html = /\.html?$/i.test(active);
  const panes = Object.keys(files);
  const preview = view === 'preview' && html && !patch;
  useEffect(() => {
    setView('edit');
    setMenu(false);
    setAction('');
  }, [active, patch]);
  function select(file: string) {
    setActive(file);
    setMenu(false);
    setView('edit');
  }
  function apply(ch: Patch) {
    if (files[ch.name] !== ch.base) {
      notify('That file has changed. Discard this suggestion and request a fresh edit.');
      return;
    }
    setUndo({ name: ch.name, body: ch.base ?? '', base: ch.body });
    setFiles({ ...files, [ch.name]: ch.body });
    select(ch.name);
    setPatch();
    notify('Applied to ' + ch.name);
  }
  function create() {
    const path = name.trim();
    if (!validName(path) || Object.hasOwn(files, path)) {
      notify('Choose a unique file name, like app.ts.');
      return;
    }
    setFiles({ ...files, [path]: '' });
    select(path);
    setName('');
    setAction('');
  }
  const lines = code.split('\n').length;
  return (
    <section className={'workspace' + (wide ? ' wide' : '')}>
      <div className="workHead">
        <button className="icon tochat" onClick={back} title="Back to conversation">
          Chat
        </button>
        <div className="relative">
          <button disabled={!!patch} className="fileName" onClick={() => setMenu(!menu)}>
            <FileCode2 />
            <span>{curr || 'Files'}</span>
            <ChevronDown size={14} />
          </button>
          {menu && (
            <>
              <div className="catch" onClick={() => setMenu(false)} />
              <div className="popover filemenu">
                {panes.map((k) => (
                  <button key={k} onClick={() => select(k)}>
                    <FileCode2 />
                    <span>{k}</span>
                    {k === active && <Check />}
                  </button>
                ))}
                <hr />
                <button
                  onClick={() => {
                    setAction('new');
                    setMenu(false);
                  }}
                >
                  <FilePlus2 />
                  New file
                </button>
                <button
                  onClick={() => {
                    picker.current?.click();
                    setMenu(false);
                  }}
                >
                  <Upload />
                  Import files
                </button>
                {active && (
                  <button
                    className="danger"
                    onClick={() => {
                      setAction('delete');
                      setMenu(false);
                    }}
                  >
                    <Trash2 />
                    Delete current file
                  </button>
                )}
              </div>
            </>
          )}
        </div>
        <input
          hidden
          type="file"
          multiple
          ref={picker}
          onChange={async (e) => {
            try {
              const incoming = await openFiles(e.target.files!);
              if (!incoming.length) return;
              const copy = { ...files };
              for (const f of incoming) {
                if (!validName(f.name)) throw Error('Unsupported file name.');
                let p = f.name,
                  seq = 1;
                while (Object.hasOwn(copy, p)) p = seq++ + '-' + f.name;
                f.name = p;
                copy[p] = f.body;
              }
              setFiles(copy);
              select(incoming[0].name);
            } catch (err) {
              notify(String(err));
            } finally {
              e.target.value = '';
            }
          }}
        />
        <div className="spacer" />
        {!patch && (
          <>
            <button className="icon" title="New file" onClick={() => setAction('new')}>
              <FilePlus2 />
            </button>
            <button className="icon" title="Import files" onClick={() => picker.current?.click()}>
              <Upload />
            </button>
            <button
              className="icon"
              title="Download workspace"
              disabled={!panes.length}
              onClick={() =>
                saveFile(
                  'orbit-workspace.zip',
                  zipSync(Object.fromEntries(panes.map((k) => [k, strToU8(files[k])]))),
                )
              }
            >
              <Download />
            </button>
          </>
        )}
        <button
          className="icon expand"
          title={wide ? 'Restore split view' : 'Expand editor'}
          onClick={() => setWide(!wide)}
        >
          {wide ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button title="Close editor" className="icon" onClick={back}>
          <X />
        </button>
      </div>
      {action === 'new' && (
        <form
          className="fileAction"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <input
            autoFocus
            value={name}
            placeholder="File name, e.g. app.ts"
            onChange={(e) => setName(e.target.value)}
          />
          <button className="primary">Create</button>
          <button type="button" className="icon" onClick={() => setAction('')}>
            <X />
          </button>
        </form>
      )}
      {action === 'delete' && (
        <div className="fileAction">
          Delete this file?
          <button
            className="danger"
            onClick={() => {
              const copy = { ...files };
              delete copy[active];
              setFiles(copy);
              select(Object.keys(copy)[0] ?? '');
              setAction('');
            }}
          >
            Delete
          </button>
          <button onClick={() => setAction('')}>Cancel</button>
        </div>
      )}
      {patch ? (
        <>
          <div className="subbar">
            <FileDiff />
            Proposed changes
            <div className="spacer" />
            <button onClick={() => setPatch()}>Discard</button>
            <button className="primary" disabled={!changes} onClick={() => apply(patch)}>
              <Check />
              Apply
            </button>
          </div>
          <pre className="diff">
            {changes?.map((d, i) => (
              <span key={i} className={d.added ? 'added' : d.removed ? 'removed' : ''}>
                {d.value
                  .replace(/\n$/, '')
                  .split('\n')
                  .map((line, j) => (
                    <span key={j}>
                      {d.added ? '+ ' : d.removed ? '- ' : '  '}
                      {line}
                      {'\n'}
                    </span>
                  ))}
              </span>
            )) ?? 'Comparison too large. Discard and try a smaller file.'}
          </pre>
        </>
      ) : active ? (
        <>
          <div className="subbar">
            <button className={!preview ? 'accent' : ''} onClick={() => setView('edit')}>
              <Code2 />
              Code
            </button>
            {html && (
              <button className={preview ? 'accent' : ''} onClick={() => setView('preview')}>
                <Eye />
                Preview
              </button>
            )}
            <div className="spacer" />
            {undo && undo.name === active && undo.base === code && (
              <button
                onClick={() => {
                  apply(undo);
                  setUndo(undefined);
                }}
              >
                <Undo2 />
                Undo
              </button>
            )}
            <CopyBtn text={code} />
          </div>
          {preview ? (
            <iframe
              title="Sandboxed HTML preview"
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              srcDoc={
                '<meta http-equiv="Content-Security-Policy" content="default-src ' +
                "'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data:; font-src data:; form-action 'none'; base-uri 'none'" +
                '">' +
                code
              }
            />
          ) : (
            <div className="editor">
              <pre ref={shadow} aria-hidden="true">
                <div className="gutter">{Array.from({ length: lines }, (_, i) => i + 1).join('\n')}</div>
                <div className="source">
                  {highlight(code, ext(active))}
                  {'\n'}
                </div>
              </pre>
              <textarea
                ref={area}
                key={active}
                spellCheck={false}
                wrap="off"
                aria-label="Source code"
                value={code}
                onKeyDown={(e) => {
                  if (e.key === 'Tab' && !e.shiftKey) {
                    e.preventDefault();
                    const a = e.currentTarget;
                    a.setRangeText('  ', a.selectionStart, a.selectionEnd, 'end');
                    setFiles({ ...files, [active]: a.value });
                  }
                }}
                onScroll={(e) => {
                  shadow.current!.scrollTo(e.currentTarget.scrollLeft, e.currentTarget.scrollTop);
                }}
                onChange={(e) => setFiles({ ...files, [active]: e.target.value })}
              />
            </div>
          )}
          <div className="status">
            {preview ? 'Isolated HTML preview' : lines + ' lines'}
            <div className="spacer" />
            {preview ? 'Inline scripts enabled' : 'Active file included in Code requests'}
          </div>
        </>
      ) : (
        <div className="blank">
          <FilesIcon />
          Create or import a file to start.
        </div>
      )}
    </section>
  );
}
