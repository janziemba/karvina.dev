import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { clampDescription, isCredibleAmount, isSaneTitleChange, polishDescriptions, polishTitles } from '../server/lib/polish';
import { jsonResponse, makeEvent, mockFetch, saveEnv } from './helpers';

describe('isSaneTitleChange', () => {
  it('accepts clean-ups', () => {
    assert.ok(isSaneTitleChange('FK: Anora', 'Anora'));
    assert.ok(isSaneTitleChange('KONCERT SKUPINY KABÁT', 'Koncert skupiny Kabát'));
    assert.ok(isSaneTitleChange('Auta - obnovená premiéra', 'Auta – obnovená premiéra'));
    assert.ok(isSaneTitleChange('FILMOVÝ KLUB – “Otec”', 'Otec'));
    assert.ok(isSaneTitleChange('Jastrzebie – Zaglebie', 'Jastrzębie – Zagłębie')); // diacritics incl. ł
    assert.ok(isSaneTitleChange('Zimní příběhy včelích medvídku', 'Zimní příběhy včelích medvídků'));
  });

  it('rejects invented or unrelated titles', () => {
    assert.ok(!isSaneTitleChange('Linda', 'Linda – komedie o stárnutí a lásce'));
    assert.ok(!isSaneTitleChange('Hamlet', 'Romeo a Julie'));
    assert.ok(!isSaneTitleChange('Hamlet', ''));
    assert.ok(!isSaneTitleChange('Pat a Mat', 'Pat a Mat: Nová dobrodružství'));
  });
});

describe('isCredibleAmount', () => {
  it('accepts amounts and free entry that the text really states', () => {
    assert.ok(isCredibleAmount('300 Kč', 'Cena kurzu: 300 Kč'));
    assert.ok(isCredibleAmount('členové 70 Kč, nečlenové 120 Kč', 'vstupné členové FK: 70 Kč/ nečlenové: 120 Kč'));
    assert.ok(isCredibleAmount('1200 Kč', 'Vstupné 1 200 Kč na osobu'));
    assert.ok(isCredibleAmount('zdarma', 'Vstup je zdarma, kapacita je omezená.'));
  });

  it('rejects amounts that are not in the text, however plausible', () => {
    assert.ok(!isCredibleAmount('150 Kč', 'Cena kurzu: 300 Kč'));
    assert.ok(!isCredibleAmount('30 Kč', 'Cena kurzu: 300 Kč')); // a number inside a longer one is not that number
    assert.ok(!isCredibleAmount('zdarma', 'Vstupenky jsou k zakoupení online.'));
  });

  it('rejects empty, long or price-less answers', () => {
    assert.ok(!isCredibleAmount('', 'Cena 100 Kč'));
    assert.ok(!isCredibleAmount('vstupenky v prodeji', 'Vstupenky v prodeji na pokladně'));
    assert.ok(!isCredibleAmount(`100 Kč ${'x'.repeat(100)}`, 'Cena 100 Kč'));
  });
});

describe('clampDescription', () => {
  it('leaves short text alone', () => {
    assert.equal(clampDescription('  Krátký popis.  '), 'Krátký popis.');
  });

  it('cuts at a sentence boundary when there is one', () => {
    const text = `${'Věta číslo jedna je docela dlouhá. '.repeat(10)}Konec.`;
    const out = clampDescription(text, 100);
    assert.ok(out.length <= 100);
    assert.ok(out.endsWith('.'));
  });

  it('otherwise cuts at a word and adds an ellipsis', () => {
    const out = clampDescription('slovo '.repeat(200), 50);
    assert.ok(out.length <= 50);
    assert.ok(out.endsWith('…'));
    assert.ok(!out.includes('slov…'));
  });
});

/** A chat response that echoes a function of each input item. */
function chatEcho(fn: (item: { index: number; title: string; description?: string }) => Record<string, unknown>) {
  return (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const input = JSON.parse(body.messages[1].content) as { index: number; title: string; description?: string }[];
    return jsonResponse({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ results: input.map(fn) }) } }],
      usage: { prompt_tokens: 10, completion_tokens: 10, cost: 0.00001 },
    });
  };
}

describe('polishTitles / polishDescriptions', () => {
  const restoreEnv = saveEnv(['OPENROUTER_API_KEY']);
  let restore: (() => void) | undefined;

  before(() => {
    process.env.OPENROUTER_API_KEY = 'test-key';
  });
  afterEach(() => restore?.());
  after(restoreEnv);

  it('polishes each distinct title once and applies it to every occurrence', async () => {
    const m = mockFetch(chatEcho((r) => ({ index: r.index, title: r.title.replace(/^FK: /, '') })));
    restore = m.restore;
    const events = [
      makeEvent({ id: '1'.repeat(20), title: 'FK: Anora', category: 'kino', time: '16:00' }),
      makeEvent({ id: '2'.repeat(20), title: 'FK: Anora', category: 'kino', time: '19:00' }),
      makeEvent({ id: '3'.repeat(20), title: 'Hamlet', category: 'divadlo' }),
    ];
    const out = await polishTitles(events);
    assert.deepEqual(out.map((e) => e.title), ['Anora', 'Anora', 'Hamlet']);
    assert.equal(m.calls.length, 1);
    const sent = JSON.parse((m.calls[0].body as { messages: { content: string }[] }).messages[1].content);
    assert.equal(sent.length, 2); // "FK: Anora" and "Hamlet"
  });

  it('keeps the original title when the model answer is not credible', async () => {
    const m = mockFetch(chatEcho((r) => ({ index: r.index, title: 'Úplně jiný název představení' })));
    restore = m.restore;
    const [out] = await polishTitles([makeEvent({ title: 'Hamlet' })]);
    assert.equal(out.title, 'Hamlet');
  });

  it('falls back to one request per title when a batch keeps failing', async () => {
    const m = mockFetch((url, init) => {
      const body = JSON.parse(String(init.body));
      const items = JSON.parse(body.messages[1].content) as unknown[];
      // 400 is not retried by the transport, so the batch fails right away.
      if (items.length > 1) return jsonResponse({ error: { code: 400, message: 'batch too creative' } }, 400);
      return chatEcho((r) => ({ index: r.index, title: r.title.replace(/^FK: /, '') }))(url, init);
    });
    restore = m.restore;
    const out = await polishTitles([makeEvent({ id: '1'.repeat(20), title: 'FK: Anora' }), makeEvent({ id: '2'.repeat(20), title: 'FK: Sny' })]);
    assert.deepEqual(out.map((e) => e.title), ['Anora', 'Sny']);
  });

  it('ignores answers whose index is out of range', async () => {
    const m = mockFetch(chatEcho((r) => ({ index: r.index + 5, title: 'Anora' })));
    restore = m.restore;
    const [out] = await polishTitles([makeEvent({ title: 'FK: Anora' })]);
    assert.equal(out.title, 'FK: Anora');
  });

  it('clamps long descriptions, clears meaningless ones and skips events without a description', async () => {
    const m = mockFetch(
      chatEcho((r) => ({ index: r.index, description: r.title === 'A' ? 'x'.repeat(900) : r.title === 'B' ? '' : 'ok', price: '' })),
    );
    restore = m.restore;
    const events = [
      makeEvent({ id: '1'.repeat(20), title: 'A', description: 'Původní A' }),
      makeEvent({ id: '2'.repeat(20), title: 'B', description: 'Původní B' }),
      makeEvent({ id: '3'.repeat(20), title: 'C', description: undefined }),
    ];
    const out = await polishDescriptions(events);
    assert.ok((out[0].description ?? '').length <= 500);
    assert.equal(out[1].description, undefined);
    assert.equal(out[2].description, undefined);
    const sent = JSON.parse((m.calls[0].body as { messages: { content: string }[] }).messages[1].content);
    assert.equal(sent.length, 2); // C has nothing to polish
  });

  it('does not send LiveSport titles to the model, since they are built from team names', async () => {
    const m = mockFetch(chatEcho((r) => ({ index: r.index, title: r.title })));
    restore = m.restore;
    const events = [
      makeEvent({ id: '1'.repeat(20), source: 'livesport', title: 'Jastrzebie – Torun', category: 'sport' }),
      makeEvent({ id: '2'.repeat(20), source: 'medk', title: 'FK: Anora', category: 'kino' }),
    ];
    await polishTitles(events);
    const sent = JSON.parse((m.calls[0].body as { messages: { content: string }[] }).messages[1].content);
    assert.deepEqual(sent.map((x: { title: string }) => x.title), ['FK: Anora']);
  });

  it('keeps the title of a skipped source even when another source has the same text', async () => {
    const m = mockFetch(chatEcho((r) => ({ index: r.index, title: r.title.toLowerCase() })));
    restore = m.restore;
    const [sport, other] = await polishTitles([
      makeEvent({ id: '1'.repeat(20), source: 'livesport', title: 'HC Karviná', category: 'sport' }),
      makeEvent({ id: '2'.repeat(20), source: 'medk', title: 'HC Karviná', category: 'sport' }),
    ]);
    assert.equal(sport.title, 'HC Karviná');
    assert.equal(other.title, 'hc karviná');
  });

  it('takes a price stated in the description into the empty price field', async () => {
    const m = mockFetch(chatEcho((r) => ({ index: r.index, description: 'Kurz trénování paměti.', price: '300 Kč' })));
    restore = m.restore;
    const [out] = await polishDescriptions([makeEvent({ title: 'Kurz', description: 'Kurz trénování paměti. Cena kurzu: 300 Kč' })]);
    assert.equal(out.price, '300 Kč');
    assert.equal(out.description, 'Kurz trénování paměti.');
    const sent = JSON.parse((m.calls[0].body as { messages: { content: string }[] }).messages[1].content);
    assert.equal(sent[0].price, ''); // the model is told the field is still empty
  });

  it('never overwrites a price the source already gave, and ignores an invented one', async () => {
    const m = mockFetch(chatEcho((r) => ({ index: r.index, description: 'Popis.', price: '999 Kč' })));
    restore = m.restore;
    const out = await polishDescriptions([
      makeEvent({ id: '1'.repeat(20), title: 'S cenou', description: 'Popis A, 300 Kč', price: '250 Kč' }),
      makeEvent({ id: '2'.repeat(20), title: 'Bez ceny', description: 'Popis B, 300 Kč' }),
    ]);
    assert.equal(out[0].price, '250 Kč');
    assert.equal(out[1].price, undefined); // 999 is not in the text
  });

  it('does nothing without an API key', async () => {
    delete process.env.OPENROUTER_API_KEY;
    const m = mockFetch(chatEcho((r) => ({ index: r.index, title: 'X' })));
    restore = () => {
      m.restore();
      process.env.OPENROUTER_API_KEY = 'test-key';
    };
    const events = [makeEvent({ title: 'FK: Anora' })];
    assert.deepEqual(await polishTitles(events), events);
    assert.equal(m.calls.length, 0);
  });
});
