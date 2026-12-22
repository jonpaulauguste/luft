<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { endingOf, type Ending } from '../analysis/ending';
  import { judgeMoves } from '../analysis/judge';
  import { moveToSan, replay } from '../analysis/position';
  import { adviceOn } from '../analysis/swings';
  import { loadBook, type Book } from '../book/book';
  import { STRENGTH } from '../engine/opponent';
  import { Responder } from '../engine/responder';
  import { app } from '../state/app.svelte';
  import { Explorer } from '../state/explorer.svelte';
  import { Lookback } from '../state/lookback.svelte';
  import { openingsSide } from '../state/side.svelte';
  import { strength } from '../state/strength.svelte';
  import { lessonsIn } from '../theory/lessons';
  import type { Color } from '../types';
  import AnalysisBoard from './AnalysisBoard.svelte';
  import EngineLines from './EngineLines.svelte';
  import { capitalize, count, plyLabel } from './format';
  import { onKeys } from './keys';
  import MoveList from './MoveList.svelte';
  import SideLine from './SideLine.svelte';
  import Steps from './Steps.svelte';
  import Verdict from './Verdict.svelte';
  import StrengthPicker from './StrengthPicker.svelte';
  import WentWrong from './WentWrong.svelte';

  interface Props {
    /** The moves before the game starts, from the starting position. */
    moves?: string[];
    /** Leave it out to let you choose. */
    side?: Color;
    /** Back to the lesson the game grew out of. */
    onleave?: () => void;
  }
  const { moves: start = [], side: given, onleave }: Props = $props();
  /** Long enough to see your own move land first. */
  const REPLY_MS = 400;

  const rating = untrack(() => app.games[0]?.rating);
  const side = $derived(given ?? openingsSide.color);
  let phase = $state<'setup' | 'playing' | 'over'>('setup');
  let moves = $state.raw(untrack(() => start));
  let thinking = $state(false);
  let failed = $state(false);
  let ending = $state.raw<Ending | null>(null);
  let at = $state(untrack(() => start.length));

  const lookback = new Lookback();
  const responder = new Responder();
  /** Goes up whenever the game changes course, so a late reply is dropped. */
  let run = 0;
  onDestroy(() => {
    run += 1;
    responder.stop();
  });

  let book = $state.raw<Book | null>(null);
  // Without it, the engine answers from the first move and openings go unnamed.
  loadBook().then(
    (loaded) => (book = loaded),
    () => undefined,
  );

  const played = $derived(replay(moves)!);
  const turn = $derived<Color>(moves.length % 2 === 0 ? 'white' : 'black');
  const yourTurn = $derived(phase === 'playing' && turn === side && !thinking);
  /** An earlier position is on the board while the game goes on. */
  const lookingBack = $derived(phase === 'playing' && at < moves.length);
  const canTakeBack = $derived(!thinking && moves.length - start.length >= 2);
  const explorer = new Explorer(() => ({
    fen: played.fens[at]!,
    you: side,
    saved: lookback.analysis?.positions[at],
    open: phase === 'over',
  }));

  const judged = $derived(
    lookback.analysis ? judgeMoves(played.moves, lookback.analysis.positions) : [],
  );
  /** The better move, next to a slip. */
  const better = $derived.by(() => {
    const slip = judged[at - 1];
    if (phase !== 'over' || explorer.exploring || !slip?.severity) return null;
    return lookback.analysis!.positions[at - 1]!.line[0] ?? null;
  });

  /** About the move that led to the position on the board, while you look back at the game. */
  const advice = $derived(
    phase === 'over' && lookback.analysis && at > 0 && at < moves.length
      ? adviceOn(played, lookback.analysis, side, at - 1)
      : null,
  );
  let boardArea = $state<HTMLElement>();

  const name = $derived(book?.nameOf(played.fens) ?? null);
  const lesson = $derived(lessonsIn(played.fens).at(-1));
  /** How many strong games the position on the board has behind it. */
  const known = $derived(
    book?.movesIn(played.fens.at(-1)!).reduce((sum, { games }) => sum + games, 0) ?? 0,
  );
  /** Your first move that strong players rarely choose, and what they play instead. */
  const departure = $derived.by(() => {
    for (const { uci, san, color, number } of played.moves.slice(start.length)) {
      if (color !== side) continue;
      const ply = (number - 1) * 2 + (color === 'black' ? 1 : 0);
      const options = book?.movesIn(played.fens[ply]!) ?? [];
      if (options.length === 0) return null;
      if (options.some((option) => option.uci === uci)) continue;
      const usual = options.slice(0, 3).map((option) => ({
        san: moveToSan(played.fens[ply]!, option.uci)!,
        games: option.games,
      }));
      return { ply, san, usual };
    }
    return null;
  });

  function setUp() {
    run += 1;
    thinking = false;
    lookback.clear();
    explorer.leave();
    moves = start;
    at = start.length;
    ending = null;
    failed = false;
    phase = 'setup';
  }
  function begin() {
    setUp();
    phase = 'playing';
    void answerBack();
  }
  /** Picks the game up again from the position on the board. */
  function playFromHere() {
    run += 1;
    lookback.clear();
    moves = moves.slice(0, at);
    ending = null;
    phase = 'playing';
    void answerBack();
  }
  async function answerBack() {
    ending = endingOf(played);
    if (ending) return finish();
    if (turn === side) return;
    const asked = ++run;
    thinking = true;
    failed = false;
    try {
      const [uci] = await Promise.all([
        responder.reply(moves, strength.value),
        new Promise((resolve) => setTimeout(resolve, REPLY_MS)),
      ]);
      if (run !== asked) return;
      add(uci);
      ending = endingOf(played);
      if (ending) finish();
    } catch {
      if (run === asked) failed = true;
    } finally {
      if (run === asked) thinking = false;
    }
  }
  function add(uci: string) {
    moves = [...moves, uci];
    at = moves.length;
  }
  function play(uci: string) {
    if (phase === 'over') return explorer.play(uci);
    if (!yourTurn) return;
    add(uci);
    void answerBack();
  }
  function takeBack() {
    moves = moves.slice(0, -2);
    at = moves.length;
  }
  function finish() {
    run += 1;
    thinking = failed = false;
    phase = 'over';
    if (moves.length > start.length) lookBack();
  }
  const lookBack = () => void lookback.run(moves);

  function go(to: number) {
    if (phase === 'setup') return;
    explorer.leave();
    at = Math.min(moves.length, Math.max(0, to));
  }
  const back = () => (explorer.exploring ? explorer.step(-1) : go(at - 1));
  const forward = () => (explorer.exploring ? explorer.step(1) : go(at + 1));
  const onkeydown = onKeys({
    ArrowLeft: back,
    ArrowRight: forward,
    Escape: () => explorer.leave(),
  });

  const result = $derived(
    !ending
      ? 'How it went'
      : ending.winner === null
        ? `A draw ${ending.how}`
        : ending.winner === side
          ? `You won ${ending.how}`
          : `${capitalize(ending.winner)} won ${ending.how}`,
  );
</script>

<svelte:window {onkeydown} />

<div class="layout">
  <div class="board" bind:this={boardArea}>
    <AnalysisBoard
      {explorer}
      orientation={side}
      lastMove={explorer.lastMove ?? moves[at - 1] ?? null}
      arrows={better ? [{ uci: better, brush: 'green' }] : []}
      onmove={(yourTurn && !lookingBack) || phase === 'over' ? play : undefined}
      label="{phase === 'setup'
        ? 'Where the game starts'
        : phase === 'over'
          ? 'The finished game'
          : lookingBack
            ? 'Looking back'
            : yourTurn
              ? 'Your move'
              : 'The board is replying'}. FEN {explorer.fen}"
    />
    {#if phase !== 'setup'}
      <Steps
        onback={back}
        onforward={forward}
        canBack={explorer.exploring ? explorer.line.at > 0 : at > 0}
        canForward={explorer.exploring
          ? explorer.line.at < explorer.line.moves.length
          : at < moves.length}
      />
    {/if}
  </div>

  <div class="side">
    {#if phase === 'setup'}
      {#if given}
        <h2>Play on against Stockfish</h2>
        <p>You have {capitalize(side)}. Choose how strong the board should be.</p>
      {:else}
        <h2>Play whatever you like</h2>
        <p>
          The board answers any opening the way strong players do. When their games run out,
          Stockfish takes over at the strength you choose.
        </p>
        <fieldset class="sides">
          <legend>Your colour</legend>
          {#each ['white', 'black'] as const as option (option)}
            <label class="chip">
              <input type="radio" bind:group={openingsSide.color} value={option} />
              {capitalize(option)}
            </label>
          {/each}
        </fieldset>
      {/if}
      <StrengthPicker />
      <p class="soft">
        {#if rating}
          Your latest chess.com rating is {rating}{rating < STRENGTH.min
            ? `, and ${STRENGTH.min} is as low as the engine goes`
            : ''}. The two scales aren’t the same, so adjust it as you go.
        {:else}
          This isn’t the same scale as chess.com’s, so adjust it as you go.
        {/if}
      </p>
      <div class="row">
        <button class="button primary" onclick={begin}>Start the game</button>
        {#if onleave}<button class="button" onclick={onleave}>Back to the lesson</button>{/if}
      </div>
    {:else}
      {#if name}
        <div class="opening">
          <h2 aria-live="polite">{name}</h2>
          {#if phase === 'playing'}
            <p class="soft">
              {known > 0
                ? `Strong players have reached this position in ${count(known, 'game')}.`
                : `Past what strong players usually play, so Stockfish answers at ${strength.value}.`}
            </p>
          {/if}
        </div>
      {/if}
      {#if phase === 'playing'}
        <Verdict
          kind={null}
          title={failed
            ? 'Stockfish stopped'
            : lookingBack
              ? 'Looking back'
              : yourTurn
                ? `Your move as ${capitalize(side)}`
                : 'The board replies…'}
        >
          {#if failed}
            <p>Your game is still here.</p>
            <button class="button" onclick={() => void answerBack()}>Ask it again</button>
          {:else if lookingBack}
            <p>Go forward to the latest position to play on.</p>
          {:else}
            <p>The evaluation stays hidden until you end the game.</p>
          {/if}
        </Verdict>
        <div class="row">
          <button class="button primary" onclick={finish} disabled={moves.length === start.length}>
            End and review
          </button>
          <button class="button" onclick={takeBack} disabled={!canTakeBack}>Take back</button>
          <button class="button" onclick={setUp}>Start over</button>
        </div>
        <details>
          <summary>Change the strength</summary>
          <StrengthPicker />
        </details>
      {:else if explorer.exploring}
        <SideLine {explorer} home="the game" onleave={() => explorer.leave()} />
      {:else if advice}
        <Verdict kind={advice.severity ?? (advice.best ? 'best' : 'good')} title={advice.headline}>
          {#if advice.detail}<p>{advice.detail}</p>{/if}
          {#if advice.betterLine}
            <p><strong>Best line:</strong> <span class="numeric">{advice.betterLine}</span></p>
          {/if}
        </Verdict>
      {:else}
        <Verdict
          kind={ending?.winner === side ? 'best' : null}
          celebrate={ending?.winner === side}
          title={result}
        >
          {#if departure}
            <p>
              You left the usual paths with <strong>
                {plyLabel(departure.ply, departure.san)}
              </strong>. Strong players choose
              {#each departure.usual as { san, games }, i (san)}{i === 0
                  ? ''
                  : i === departure.usual.length - 1
                    ? ' or '
                    : ', '}{san} ({count(games, 'game')}){/each}.
            </p>
          {:else if book}
            <p>You played what strong players play for as long as their games went.</p>
          {/if}
        </Verdict>
      {/if}
      {#if phase === 'over'}
        <EngineLines {explorer} />
        <div class="row">
          <button class="button primary" onclick={setUp}>Play again</button>
          {#if at < moves.length && !explorer.exploring}
            <button class="button" onclick={playFromHere}>Play on from this position</button>
          {/if}
          {#if onleave}
            <button class="button" onclick={onleave}>Back to the lesson</button>
          {:else if lesson}
            <a class="button" href="#/openings/{lesson.id}">Learn the {lesson.name}</a>
          {/if}
        </div>
        <WentWrong
          {lookback}
          {played}
          {side}
          from={start.length}
          current={at}
          onselect={go}
          onswing={({ ply }) => {
            go(ply + 1);
            boardArea?.scrollIntoView({ block: 'nearest' });
          }}
          onretry={lookBack}
        />
      {/if}
      <MoveList
        moves={played.moves}
        at={explorer.exploring ? null : at}
        severities={judged.map((move) => move.severity)}
        onselect={go}
      />
    {/if}
  </div>
</div>

<style>
  .layout {
    display: grid;
    grid-template-columns: minmax(0, max(24rem, calc(100dvh - 8.5rem))) minmax(20rem, 1fr);
    gap: 2.5rem;
    align-items: start;
  }
  .side {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
  }
  .opening {
    display: grid;
    gap: 0.25rem;
  }
  .sides {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .sides legend {
    margin-bottom: 0.4rem;
    font-weight: 700;
  }
  .sides .chip {
    border-color: var(--raised);
    color: var(--ink);
  }
  .sides .chip:has(:checked) {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--sheet);
  }
  .sides .chip:has(:focus-visible) {
    outline-color: var(--accent);
  }
  summary {
    min-height: 2.75rem;
    align-content: center;
    font-weight: 700;
    cursor: pointer;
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
