import test from 'node:test';
import assert from 'node:assert/strict';
import { demo, generate, local, readSSE, payload, sampleFile, validName, threadMarkdown, OutputLimitError } from './core';

test('A split UTF-8 stream preserves tokens, skips comments and reports usage', async () => {
  const encoder = new TextEncoder();
  const data = encoder.encode(
    ': keepalive\n\ndata: {"choices":[{"delta":{"content":"👋"}}]}\r\n\r\ndata: {"usage":{"total_tokens":9}}\n\ndata: [DONE]\n\n',
  );
  const response = new Response(
    new ReadableStream({
      start(c) {
        for (const byte of data) c.enqueue(Uint8Array.of(byte));
        c.close();
      },
    }),
  );
  let output = '';
  const count = await readSSE(response, (chunk) => (output += chunk));
  assert.equal(count, 9);
  assert.equal(output, '👋');
});
test('Truncated streams, provider failures and invalid credentials surface as errors', async () => {
  await assert.rejects(
    readSSE(new Response(': disconnected\n\n'), () => {}),
    /connection closed/,
  );
  await assert.rejects(
    readSSE(new Response('data: {"error":{"message":"quota"}}\n'), () => {}),
    /quota/,
  );
  await assert.rejects(
    readSSE(new Response('', { status: 401 }), () => {}),
    /401/,
  );
});
test('Demo can be stopped and never produces more text after cancellation', async () => {
  const c = new AbortController();
  let words = '';
  await assert.rejects(
    generate(
      local,
      [{ role: 'user', content: 'Write a Go health endpoint' }],
      undefined,
      '',
      c.signal,
      (s) => {
        words += s;
        c.abort();
      },
      0,
    ),
    { name: 'AbortError' },
  );
  assert.equal(words.length, 14);
});
test('Active file is only sent when included explicitly', () => {
  const file = { name: 'index.html', body: sampleFile };
  const msgs = [{ role: 'user' as const, content: 'add reset' }];
  assert.equal(payload(msgs).at(-1)!.content, 'add reset');
  assert.ok(payload(msgs, file).at(-1)!.content.includes(sampleFile));
  assert.equal(msgs[0].content, 'add reset');
  const changed = demo('Add a reset button', [], file);
  assert.ok(changed.includes('value = 0;') && changed.includes('id="Reset"'));
  assert.ok(!file.body.includes('id="Reset"'));
});
test('File paths reject traversal and prototype keys', () => {
  for (const f of ['../x', 'a/../x', '/tmp/x', '__proto__', 'a\\x', 'x//foo', 'x/constructor'])
    assert.equal(validName(f), false);
  assert.equal(validName('app/file-1.ts'), true);
});
test('Extractive summaries and review use the attached text', () => {
  const source =
    'Events arrive asynchronously. Events are stored locally. The browser displays live events.';
  assert.ok(demo('Summarize this text', [{ name: 'x.txt', body: source }]).includes('stored locally'));
  assert.match(demo('Review', [], { name: 'a.ts', body: 'const n=1\nconsole.log(n)' }), /Line 2/);
});

test('SSE combines multiple data fields into one JSON event, including split CRLF boundaries', async () => {
  const data = new TextEncoder().encode(
    'event: message\r\ndata: {"choices":[\r\n: comment\r\ndata: {"delta":{"content":"hello"}}]}\r\n\r\n' +
      'data: {"usage":\ndata: {"total_tokens":12}}\n\n' +
      'data: [DONE]\n',
  );
  const chunks: string[] = [];
  const response = new Response(new ReadableStream({
    start(c) {
      for (const byte of data) c.enqueue(Uint8Array.of(byte));
      c.close();
    },
  }));
  assert.equal(await readSSE(response, (chunk) => chunks.push(chunk)), 12);
  assert.deepEqual(chunks, ['hello']);
});

test('Markdown exports distinguish completed, stopped and incomplete replies without leaking provider errors', () => {
  const content = 'The result is\n```js\npartial';
  const base = { id: 'fixture', title: 'Export', updated: 0 };
  const message = { role: 'assistant' as const, model: 'Demo', content };
  const format = (m: typeof message & { stopped?: boolean; error?: string }) =>
    threadMarkdown({ ...base, messages: [{ role: 'user', content: 'Question',
      files: [{ name: 'example.txt', body: 'Attachment text' }] }, m] });
  const prefix = '# Export\n\n## You\n\nQuestion\n\nexample.txt\n\nAttachment text\n\n## Demo\n\n';
  assert.equal(format(message), prefix + content);
  assert.equal(format({ ...message, stopped: true }), prefix + '**Response stopped**\n\n' + content);
  assert.equal(format({ ...message, error: 'private provider error' }), prefix + '**Response incomplete**\n\n' + content);
});

test('SSE accepts bare CR and mixed line endings across every byte boundary', async () => {
  const raw = 'data: {"choices":[\rdata\rdata: {"delta":{"content":"hello"}}]}\r\r' +
    'data: {"usage":{"total_tokens":5}}\r\n\r\n' +
    'data: [DONE]\r\r';
  const bytes = new TextEncoder().encode(raw);
  const response = new Response(new ReadableStream({
    start(c) {
      for (const b of bytes) c.enqueue(Uint8Array.of(b));
      c.close();
    },
  }));
  const parts: string[] = [];
  assert.equal(await readSSE(response, (chunk) => parts.push(chunk)), 5);
  assert.deepEqual(parts, ['hello']);
});

test('token-limited streams retain partial text and final usage but do not resolve as success', async () => {
  const text = 'An unfinished reply\n```js\nconst x=1;\n```';
  for (const reason of ['length', 'stop']) {
    const stream = [
      { choices: [{ delta: { content: text } }] },
      { choices: [{ finish_reason: reason }] },
      { choices: [{ finish_reason: reason }], usage: { total_tokens: 12 } },
    ].map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('') + 'data: [DONE]\n\n';
    const parts: string[] = [];
    const result = readSSE(new Response(stream), part => parts.push(part));
    if (reason === 'length') {
      await assert.rejects(result, error => error instanceof OutputLimitError && error.usage === 12);
    } else {
      assert.equal(await result, 12);
    }
    assert.deepEqual(parts, [text]);
  }
  await assert.rejects(
    readSSE(new Response('data: {"choices":[{"finish_reason":"length"}]}\n\n'), () => {}),
    error => error instanceof OutputLimitError && error.usage === 0,
  );
});
