<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { judgeMoves, THRESHOLDS } from '../analysis/judge';
  import { finalEvaluation, moveToSan, replay } from '../analysis/position';
  import { nextCard } from '../coach/training';
  import { adviceOn, triedMove, type Swing } from '../analysis/swings';
  import { loadBook, type Book } from '../book/book';
  import { Responder } from '../engine/responder';
  import { Scales } from '../engine/weigh';
  import { app } from '../state/app.svelte';
  import { Explorer } from '../state/explorer.svelte';
  import { Lookback } from '../state/lookback.svelte';
  import { strength } from '../state/strength.svelte';
  import { Walk } from '../state/walk.svelte';
  import { findTheory, type Course, type Step } from '../theory/follow';
  import type { Lesson, LessonLine } from '../theory/lessons';
  import { chosenInstead, lineCard, nextLine, upTo, type Depth } from '../theory/practice';
  import type { Color } from '../types';
  import AnalysisBoard from './AnalysisBoard.svelte';
  import EngineLines from './EngineLines.svelte';
  import { capitalize, count, plyLabel } from './format';
  import { onKeys } from './keys';
  import LookingBack from './LookingBack.svelte';
  import SideLine from './SideLine.svelte';
  import Steps from './Steps.svelte';
  import StrengthPicker from './StrengthPicker.svelte';
  import Verdict from './Verdict.svelte';
  import WentWrong from './WentWrong.svelte';

  interface Props {
    lesson: Lesson;
    depth: Depth;
    /** Asks for this line only. Otherwise the lesson decides what comes next. */
    only?: { line: LessonLine; side: Color };
    /** What to do after the line, instead of going on to another one. */
    onnext?: () => void;
    /** Starts a game against the engine from the end of the line. */
    onplayon?: (moves: string[], side: Color) => void;
  }
  const { lesson, depth, only, onnext, onplayon }: Props = $props();
  interface News {
    ply: number;
    title: string;
    text: string;
    /** For a good move that isn't in the lessons, what else there was to play. */
    choice?: {
      uci: string;
      /** The line's own move. */
      line: Step | null;
      /** The engine's choice. Undefined until it's found, null if it couldn't be. */
      best?: Step | null;
    };
  }
  const REPLY_MS = 500;

  let side = $state<Color>(untrack(() => only?.side ?? lesson.side));
  /** The lesson on the board. Your moves can lead into another opening. */
  let here = $state.raw(untrack(() => lesson));
  const cardFor = (candidate: LessonLine) => app.cards.get(lineCard(here.id, candidate.id, side));

  let line = $state.raw(untrack(() => only?.line ?? nextLine(here.lines, cardFor, Date.now())));
  const isNew = untrack(() => !cardFor(line));
  /** The moves played, then what the line still has in store. */
  let course = $state.raw<Step[]>(untrack(() => upTo(line, depth)));
  let at = $state(0);
  /** Past what the lessons cover, so the engine answers your moves. */
  let free = $state(false);
  /** The engine's choice for you, once you're past the lessons. */
  let hint = $state.raw<Step | null>(null);
  /** Where you last left a line, to be able to go back. */
  let left = $state.raw<{
    lesson: Lesson;
    line: LessonLine;
    course: Step[];
    at: number;
    san: string;
  } | null>(null);
  /** What to say about the move you just made. */
  let news = $state.raw<News | null>(null);
  /** A move that gives too much away. */
  let wrong = $state<string | null>(null);
  /** The answer is on the board, after a miss or because you asked. */
  let shown = $state(false);
  let missed = $state.raw<{ ply: number; move: Step; free: boolean }[]>([]);
  /** The moves you tried that gave too much away. */
  let tries = $state.raw<Swing[]>([]);
  /** The move the engine is looking at. */
  let checking = $state<string | null>(null);
  let failed = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Goes up whenever the board changes course, so answers to older questions are dropped. */
  let run = 0;
  const scales = new Scales();
  const responder = new Responder();
  const lookback = new Lookback();
  /** Names the opening once you're past the lessons. */
  let book = $state.raw<Book | null>(null);
  loadBook().then(
    (loaded) => (book = loaded),
    () => undefined,
  );
  onDestroy(() => {
    run += 1;
    clearTimeout(timer);
    scales.stop();
    responder.stop();
  });

  const practisable = $derived(here.lines.filter(({ trap }) => !trap));
  const played = $derived(replay(course.map((move) => move.uci))!);
  const fen = $derived(played.fens[at]!);
  const total = $derived(free ? depth * 2 : course.length);
  const done = $derived(at >= total || (free && finalEvaluation(fen) !== null));
  const yourTurn = $derived(!done && (at % 2 === 0) === (side === 'white'));
  const expected = $derived(free ? hint : course[at]);
  /** Your last move, whose idea is worth reading while the board replies. */
  const lastYours = $derived.by(() => {
    const ply = yourTurn || done ? at - 1 : at;
    const yours = (ply % 2 === 0) === (side === 'white') ? ply : ply - 1;
    return yours >= 0 && yours < at ? yours : null;
  });
  const reply = $derived(yourTurn && at > 0 ? course[at - 1]! : null);
  const fresh = $derived(news && !shown && news.ply === at - (yourTurn ? 2 : 1) ? news : null);

  const walk: Walk = new Walk(
    () => at,
    () => explorer,
  );
  const explorer = new Explorer(() => ({ fen: played.fens[walk.ply]!, you: side, open: done }));
  const openingName = $derived(free ? (book?.nameOf(played.fens.slice(0, at + 1)) ?? null) : null);
  /** Shows a jump in the evaluation, with the better move next to it. */
  let boardArea = $state<HTMLElement>();
  function showSwing({ ply, uci, tried }: Swing) {
    explorer.leave();
    walk.to(tried ? ply : ply + 1);
    if (tried) explorer.play(uci);
    boardArea?.scrollIntoView({ block: 'nearest' });
  }
  const advice = $derived(
    lookback.analysis && walk.ply > 0
      ? adviceOn(played, lookback.analysis, side, walk.ply - 1)
      : null,
  );
  const arrow = $derived.by(() => {
    if (explorer.exploring) return null;
    const { analysis } = lookback;
    if (analysis && walk.ply > 0) {
      const [before, after] = analysis.positions.slice(walk.ply - 1, walk.ply + 1);
      const slip = judgeMoves([played.moves[walk.ply - 1]!], [before!, after!])[0]!;
      if (slip.severity) return before!.line[0] ?? null;
    }
    if (!walk.back) return shown && expected ? expected.uci : null;
    // Back where there was a better move, before or after you made yours.
    if (!news || walk.ply < news.ply || walk.ply > news.ply + 1) return null;
    const { best, uci } = news.choice ?? {};
    return best && best.uci !== uci ? best.uci : null;
  });

  function clear() {
    run += 1;
    clearTimeout(timer);
    lookback.clear();
    walk.toLatest();
    explorer.leave();
    wrong = checking = hint = null;
    shown = failed = false;
  }
  function begin(next: LessonLine) {
    clear();
    line = next;
    course = upTo(next, depth);
    at = 0;
    free = false;
    left = news = null;
    missed = [];
    tries = [];
    answerBack();
  }
  /** Back to the position where you left the line. */
  function goBack() {
    if (!left) return;
    clear();
    ({ lesson: here, line, course, at } = left);
    missed = missed.filter(({ ply }) => ply <= at);
    tries = tries.filter(({ ply }) => ply <= at);
    free = false;
    left = news = null;
  }

  /** The board's move, or what you could play if it's your turn. */
  function answerBack() {
    clearTimeout(timer);
    if (done) return finish();
    if (yourTurn) {
      if (free) void findHint();
    } else if (free) {
      void improvise();
    } else {
      timer = setTimeout(() => {
        at += 1;
        if (done) finish();
      }, REPLY_MS);
    }
  }
  async function stepFrom(position: string): Promise<Step> {
    const uci = (await scales.look(position)).line[0]!;
    return { uci, san: moveToSan(position, uci)! };
  }
  /** Failing isn't a problem yet: your next move asks again. */
  async function findHint() {
    const asked = run;
    const found = await stepFrom(fen).catch(() => null);
    if (run === asked) hint = found;
  }
  async function improvise() {
    const asked = run;
    failed = false;
    try {
      const [uci] = await Promise.all([
        responder.reply(
          course.map((move) => move.uci),
          strength.value,
        ),
        new Promise((resolve) => setTimeout(resolve, REPLY_MS)),
      ]);
      const moves = [...course, { uci, san: moveToSan(fen, uci)! }];
      const theory = await findTheory(here, moves, side);
      if (run !== asked) return;
      const { back, ply } = walk;
      take(theory, moves);
      // Don't interrupt looking back.
      if (back) walk.to(ply);
    } catch {
      failed = run === asked;
    }
  }
  /** Puts these moves on the board, and goes on with theory where there is any. */
  function take(theory: Course | null, moves: Step[]) {
    clear();
    free = !theory;
    if (theory) {
      ({ lesson: here, line } = theory);
      course = theory.moves.slice(0, depth * 2);
    } else {
      course = moves;
    }
    at = moves.length;
    answerBack();
  }
  untrack(answerBack);

  const lookBack = () => void lookback.run(played.moves.slice(0, at).map((move) => move.uci));
  function finish() {
    lookBack();
    const [target, from] = free && left ? [left.line, left.lesson] : [line, here];
    // Leaving a line on a good move is neither a pass nor a miss.
    if (free && !missed.some((miss) => !miss.free)) return;
    const id = lineCard(from.id, target.id, side);
    void app.saveCard(nextCard(id, app.cards.get(id), missed.length === 0, Date.now()));
  }
  function miss(move: Step) {
    if (!missed.some(({ ply }) => ply === at)) missed = [...missed, { ply: at, move, free }];
    shown = true;
  }
  async function answer(uci: string) {
    if (done) return explorer.play(uci);
    if (!yourTurn || checking) return;
    failed = false;
    if (!free && uci === course[at]!.uci) {
      wrong = null;
      shown = false;
      at += 1;
      return answerBack();
    }
    const asked = run;
    const position = fen;
    const san = moveToSan(position, uci)!;
    checking = san;
    wrong = null;
    try {
      const moves = [...course.slice(0, at), { uci, san }];
      const theory = await findTheory(here, moves, side);
      if (run !== asked) return;
      if (theory) return leave(theory, moves, ...welcome(theory, san));

      const best = expected ?? (await stepFrom(position));
      const games = free ? 0 : chosenInstead(best, san);
      let fine = games > 0 || uci === best.uci;
      if (!fine) {
        const theirs = await scales.chanceAfter(position, best.uci);
        const yours = await scales.chanceAfter(position, uci);
        fine = theirs - yours < THRESHOLDS.inaccuracy;
        if (!fine) {
          const after = replay([uci], position)!.fens[1]!;
          const looks = await Promise.all([scales.look(position), scales.look(after)]);
          const known = tries.some((swing) => swing.ply === at && swing.uci === uci);
          if (run === asked && !known) {
            tries = [...tries, triedMove(at, position, uci, [looks[0], looks[1]])];
          }
        }
      }
      if (run !== asked) return;
      if (fine) {
        const strongest = free ? Promise.resolve(best) : stepFrom(position).catch(() => null);
        const choice = { uci, line: free ? null : best };
        const why = games > 0 ? `Strong players chose it in ${count(games, 'game')}. ` : '';
        leave(
          null,
          moves,
          free ? `${san} is a good move` : `${san} is fine too`,
          free ? '' : `${why}You’re off the line now, so the board answers whatever you play.`,
          choice,
        );
        const told = news;
        const found = await strongest;
        if (news && news === told) news = { ...news, choice: { ...choice, best: found } };
      } else {
        if (free) hint = best;
        wrong = san;
        miss(best);
      }
    } catch {
      failed = run === asked;
    } finally {
      if (run === asked) checking = null;
    }
  }
  function welcome({ lesson: to, line: next }: Course, san: string): [string, string] {
    if (to.id !== here.id)
      return [`${san} is the ${to.name}`, `You’re now playing “${next.name}”.`];
    if (free) return ['Back in theory', `You’ve reached “${next.name}”.`];
    return [`${san} is another line`, `You’re now playing “${next.name}”.`];
  }
  function leave(
    theory: Course | null,
    moves: Step[],
    title: string,
    text: string,
    choice?: News['choice'],
  ) {
    if (!free) left = { lesson: here, line, course, at, san: moves[at]!.san };
    news = { ply: at, title, text, choice };
    take(theory, moves);
  }
  const another = () => begin(nextLine(here.lines, cardFor, Date.now(), line.id));

  function toLatest() {
    walk.toLatest();
    explorer.leave();
  }
  const onkeydown = onKeys({
    ArrowLeft: walk.stepBack,
    ArrowRight: walk.stepForward,
    Escape: toLatest,
  });
  const label = (ply: number, { san } = course[ply]!) => plyLabel(ply, san);
</script>

<svelte:window {onkeydown} />

{#snippet better(choice: News['choice'])}
  {#if choice?.best === undefined}
    {#if choice}<p>Looking for the best move…</p>{/if}
  {:else if choice.best?.uci === choice.uci}
    <p>It’s the engine’s first choice too.</p>
  {:else if choice.best}
    <p>
      <strong>The best move was {choice.best.san}</strong>{choice.line?.uci === choice.best.uci
        ? ', as in the line.'
        : choice.line
          ? `. The line plays ${choice.line.san}.`
          : '.'}
    </p>
  {/if}
{/snippet}

<div class="layout">
  <div class="board" bind:this={boardArea}>
    <AnalysisBoard
      {explorer}
      orientation={side}
      lastMove={explorer.lastMove ?? course[walk.ply - 1]?.uci ?? null}
      arrows={arrow ? [{ uci: arrow, brush: 'green' }] : []}
      onmove={(yourTurn && !checking && !walk.back) || done ? answer : undefined}
      label="{walk.back
        ? 'Looking back'
        : yourTurn
          ? 'Your move'
          : done
            ? 'End of the line'
            : 'The board is replying'}. FEN
      {explorer.fen}"
    />
    <Steps
      onback={walk.stepBack}
      onforward={walk.stepForward}
      canBack={walk.canStepBack}
      canForward={walk.canStepForward}
    />
  </div>

  <div class="side">
    <div class="row between">
      <p>
        <label>
          <span class="visually-hidden">Line</span>
          <select
            value={line.id}
            onchange={(event) =>
              begin(practisable.find(({ id }) => id === event.currentTarget.value)!)}
          >
            {#each practisable as { id, name } (id)}<option value={id}>{name}</option>{/each}
          </select>
        </label>
        {#if here.id !== lesson.id}<span>{here.name}</span>{/if}
        {#if openingName}<strong>{openingName}</strong>{/if}
        <span class="soft numeric">
          Move {Math.min(Math.floor(at / 2) + 1, Math.ceil(total / 2))} of
          {Math.ceil(total / 2)}
        </span>
      </p>
      {#if !only}
        <button
          class="button"
          onclick={() => {
            side = side === 'white' ? 'black' : 'white';
            begin(nextLine(here.lines, cardFor, Date.now()));
          }}
        >
          Play {side === 'white' ? 'Black' : 'White'} instead
        </button>
      {/if}
    </div>

    {#if done && explorer.exploring}
      <SideLine {explorer} home="the end of the line" onleave={toLatest} />
      <EngineLines {explorer} />
    {:else if walk.back}
      <LookingBack
        after={walk.ply > 0 ? label(walk.ply - 1) : undefined}
        home={done ? 'the end of the line' : 'the latest move'}
        onleave={toLatest}
      >
        {#if walk.ply > 0 && course[walk.ply - 1]!.note}<p>{course[walk.ply - 1]!.note}</p>{/if}
        {#if advice}
          <p><strong>{advice.headline}.</strong> {advice.detail}</p>
        {:else if walk.ply - 1 === news?.ply}
          {@render better(news.choice)}
        {/if}
      </LookingBack>
      {#if done}<EngineLines {explorer} />{/if}
    {:else if done}
      <Verdict
        kind={missed.length === 0 ? 'best' : null}
        celebrate={missed.length === 0}
        title={missed.length > 0
          ? `${count(missed.length, 'move')} to look at again`
          : free
            ? 'You held your own'
            : 'You know this line'}
      >
        {#if missed.length > 0}
          <p>The moves to remember:</p>
          <ul>
            {#each missed as { ply, move } (ply)}
              <li><strong>{label(ply, move)}</strong> {move.note ?? ''}</li>
            {/each}
          </ul>
        {/if}
        {#if free && left}
          <p>
            You left “{left.line.name}” at move {Math.floor(left.at / 2) + 1}, so it still comes
            back for practice.
          </p>
        {:else if missed.length > 0}
          <p>This line comes back in ten minutes.</p>
        {:else}
          <p>It comes back in a while, to check it stuck.</p>
        {/if}
      </Verdict>
      <EngineLines {explorer} />
      <div class="row">
        <button class="button primary" onclick={onnext ?? another}>
          {onnext ? 'Next' : 'Next line'}
        </button>
        <button class="button" onclick={() => begin(line)}>Play it again</button>
        {#if left}<button class="button" onclick={goBack}>Take back {left.san}</button>{/if}
        {#if onplayon}
          <button
            class="button"
            onclick={() =>
              onplayon(
                course.slice(0, at).map((move) => move.uci),
                side,
              )}
          >
            Play on from here
          </button>
        {/if}
        <a class="button" href="#/openings/{here.id}">
          {onnext ? 'Open the lesson' : 'Back to the lesson'}
        </a>
      </div>
    {:else}
      {#key `${fresh ? `after ${fresh.ply}` : at} ${line.id} ${wrong} ${shown} ${checking} ${failed}`}
        <Verdict
          kind={checking || failed ? null : wrong ? 'mistake' : fresh ? 'good' : null}
          title={checking
            ? `Checking ${checking}…`
            : failed
              ? 'The chess engine stopped'
              : shown && expected
                ? wrong
                  ? `Not ${wrong}. The move is ${expected.san}`
                  : `The move is ${expected.san}`
                : fresh
                  ? fresh.title
                  : yourTurn
                    ? `Your move as ${capitalize(side)}`
                    : 'The board replies…'}
        >
          {#if failed}
            {#if yourTurn}
              <p>Try the move again.</p>
            {:else}
              <div>
                <button class="button primary" onclick={improvise}>Ask for its move again</button>
              </div>
            {/if}
          {:else if checking}
            <p>Seeing whether it’s as good as {free ? 'the best move' : 'the line’s move'}.</p>
          {:else if shown && expected}
            {#if wrong}<p>{wrong} gives too much away here.</p>{/if}
            {#if expected.note}<p>{expected.note}</p>{/if}
            <p>Play {expected.san}, or another good move, to go on.</p>
          {:else if fresh}
            {@render better(fresh.choice)}
            {#if fresh.text}<p>{fresh.text}</p>{/if}
            <p>{yourTurn ? `Your move as ${capitalize(side)}.` : 'The board replies…'}</p>
          {:else if at === 0}
            <p>Play your side from memory. The board answers any good move, even off the line.</p>
            {#if only && isNew}
              <p>
                This line is new to you.
                <a href="#/openings/{here.id}">Read through it first</a> if you like.
              </p>
            {/if}
          {:else if !free && line.model && course[at]?.of === 0}
            <p>Theory has split, so this follows {line.model.title}.</p>
          {/if}
        </Verdict>
      {/key}
      <div class="row">
        {#if yourTurn && !shown && !checking}
          <button
            class="button"
            disabled={!expected}
            onclick={() => {
              wrong = null;
              miss(expected!);
            }}
          >
            Show the move
          </button>
        {/if}
        {#if left}<button class="button" onclick={goBack}>Take back {left.san}</button>{/if}
        <button class="button" onclick={onnext ?? another}>Skip this line</button>
      </div>
      {#if !shown && (reply || lastYours !== null)}
        <dl>
          {#if lastYours !== null && course[lastYours]!.note}
            <dt>You played {label(lastYours)}</dt>
            <dd>{course[lastYours]!.note}</dd>
          {/if}
          {#if reply}
            <dt>{capitalize(side === 'white' ? 'black' : 'white')} played {label(at - 1)}</dt>
            {#if reply.note}<dd>{reply.note}</dd>{/if}
          {/if}
        </dl>
      {/if}
    {/if}
    {#if done}
      <WentWrong
        {lookback}
        {played}
        {side}
        {tries}
        current={walk.ply}
        onselect={(ply) => {
          explorer.leave();
          walk.to(ply);
        }}
        onswing={showSwing}
        onretry={lookBack}
      />
    {:else if free}
      <details>
        <summary>Change how strong the board plays ({strength.value})</summary>
        <StrengthPicker />
      </details>
    {/if}
  </div>
</div>

<style>
  .layout {
    display: grid;
    /* As large as the window's height allows, while the text keeps a readable width. */
    grid-template-columns: minmax(0, max(24rem, calc(100dvh - 8.5rem))) minmax(20rem, 1fr);
    gap: 2.5rem;
    align-items: start;
  }
  .side {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
  }
  .between {
    justify-content: space-between;
  }
  .between p {
    display: grid;
    gap: 0.35rem;
    min-width: 0;
  }
  select {
    width: 100%;
    min-height: 2.75rem;
    padding: 0.4rem 0.7rem;
    border: 2px solid var(--raised);
    border-radius: var(--radius);
    background: var(--raised);
    font-weight: 700;
  }
  summary {
    min-height: 2.75rem;
    align-content: center;
    font-weight: 700;
    cursor: pointer;
  }
  li + li {
    margin-top: 0.5rem;
  }
  dt {
    font-weight: 700;
  }
  dd + dt {
    margin-top: 0.9rem;
  }
  @media (max-width: 1000px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
    }
    .board {
      width: 100%;
      max-width: 40rem;
      margin-inline: auto;
    }
  }
</style>
