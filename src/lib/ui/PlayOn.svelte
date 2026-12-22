<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { analyzeGame } from '../analysis/analyze';
  import { endingOf, type Ending } from '../analysis/ending';
  import { judgeMoves, type JudgedMove } from '../analysis/judge';
  import { moveToSan, replay } from '../analysis/position';
  import { Opponent, STRENGTH, strengthFor } from '../engine/opponent';
  import { EnginePool } from '../engine/pool';
  import { app } from '../state/app.svelte';
  import { Explorer } from '../state/explorer.svelte';
  import type { Analysis, Color } from '../types';
  import AnalysisBoard from './AnalysisBoard.svelte';
  import EngineLines from './EngineLines.svelte';
  import { capitalize } from './format';
  import { onKeys } from './keys';
  import MoveList from './MoveList.svelte';
  import SideLine from './SideLine.svelte';
  import Steps from './Steps.svelte';
  import Verdict from './Verdict.svelte';
  import WinGraph from './WinGraph.svelte';

  interface Props {
    /** The moves before the game starts, from the starting position. */
    moves: string[];
    side: Color;
    onleave: () => void;
  }
  const { moves: start, side, onleave }: Props = $props();
  /** Long enough to see your own move land first. */
  const REPLY_MS = 400;
  const TURNING_POINTS = 3;

  const rating = untrack(() => app.games[0]?.rating);
  let strength = $state(strengthFor(rating));
  let phase = $state<'setup' | 'playing' | 'over'>('setup');
  let moves = $state.raw(untrack(() => start));
  let thinking = $state(false);
  let failed = $state(false);
  let ending = $state.raw<Ending | null>(null);
  let at = $state(untrack(() => start.length));

  let opponent: Opponent | null = null;
  let pool: EnginePool | null = null;
  function stopEngines() {
    opponent?.stop();
    pool?.stop();
    opponent = pool = null;
  }
  onDestroy(stopEngines);

  const played = $derived(replay(moves)!);
  const turn = $derived<Color>(moves.length % 2 === 0 ? 'white' : 'black');
  const yourTurn = $derived(phase === 'playing' && turn === side && !thinking);
  /** An earlier position is on the board while the game goes on. */
  const lookingBack = $derived(phase === 'playing' && at < moves.length);
  const canTakeBack = $derived(!thinking && moves.length - start.length >= 2);
  const explorer = new Explorer(() => ({
    fen: played.fens[at]!,
    you: side,
    saved: analysis?.positions[at],
    open: phase === 'over',
  }));

  let analysis = $state.raw<Analysis | null>(null);
  let analysisFailed = $state(false);
  const judged = $derived(analysis ? judgeMoves(played.moves, analysis.positions) : []);
  /** Your costliest moves since the game began. */
  const turning = $derived(
    judged
      .filter((move) => move.ply >= start.length && move.color === side && move.severity)
      .sort((a, b) => b.loss - a.loss)
      .slice(0, TURNING_POINTS),
  );

  function setUp() {
    stopEngines();
    explorer.leave();
    moves = start;
    at = start.length;
    ending = analysis = null;
    failed = analysisFailed = false;
    phase = 'setup';
  }
  function begin() {
    setUp();
    phase = 'playing';
    opponent = new Opponent(strength);
    void answerBack();
  }
  async function answerBack() {
    ending = endingOf(played);
    if (ending) return finish();
    if (turn === side) return;
    const asked = opponent;
    thinking = true;
    failed = false;
    try {
      const [uci] = await Promise.all([
        opponent!.reply(moves),
        new Promise((resolve) => setTimeout(resolve, REPLY_MS)),
      ]);
      if (opponent !== asked) return;
      add(uci);
      ending = endingOf(played);
      if (ending) finish();
    } catch {
      if (opponent !== asked) return;
      asked?.stop();
      opponent = new Opponent(strength);
      failed = true;
    } finally {
      thinking = false;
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
  function resign() {
    ending = { winner: side === 'white' ? 'black' : 'white', how: 'by resignation' };
    finish();
  }
  function finish() {
    phase = 'over';
    opponent?.stop();
    opponent = null;
    if (moves.length > start.length) void lookBack();
  }
  async function lookBack() {
    analysisFailed = false;
    const engines = (pool = new EnginePool());
    try {
      const result = await analyzeGame({ id: 'practice', moves }, engines);
      if (pool === engines) analysis = result;
    } catch {
      if (pool === engines) analysisFailed = true;
    } finally {
      if (pool === engines) {
        engines.stop();
        pool = null;
      }
    }
  }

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

  const nameOf = ({ number, color, san }: JudgedMove) =>
    `${number}${color === 'white' ? '.' : '…'} ${san}`;
  const better = ({ ply, uci }: JudgedMove) => {
    const best = analysis?.positions[ply]?.line[0];
    return best && best !== uci ? moveToSan(played.fens[ply]!, best) : null;
  };
  const result = $derived(
    !ending
      ? ''
      : ending.winner === null
        ? `A draw ${ending.how}`
        : ending.winner === side
          ? `You won ${ending.how}`
          : ending.how === 'by resignation'
            ? 'You resigned'
            : `Stockfish won ${ending.how}`,
  );
</script>

<svelte:window {onkeydown} />

<div class="layout">
  <div class="board">
    <AnalysisBoard
      {explorer}
      orientation={side}
      lastMove={explorer.lastMove ?? moves[at - 1] ?? null}
      onmove={(yourTurn && !lookingBack) || phase === 'over' ? play : undefined}
      label="{phase === 'setup'
        ? 'Where the game starts'
        : phase === 'over'
          ? 'The finished game'
          : lookingBack
            ? 'Looking back'
            : yourTurn
              ? 'Your move'
              : 'Stockfish is thinking'}. FEN {explorer.fen}"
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
      <h2>Play on against Stockfish</h2>
      <p>You have {capitalize(side)}. Choose how strong the engine should be.</p>
      <label class="strength">
        <span>Strength <strong class="numeric">{strength}</strong></span>
        <input
          type="range"
          min={STRENGTH.min}
          max={STRENGTH.max}
          step={STRENGTH.step}
          bind:value={strength}
        />
        <span class="ends soft numeric" aria-hidden="true">
          <span>{STRENGTH.min}</span><span>{STRENGTH.max}</span>
        </span>
      </label>
      <p class="soft">
        {#if rating}
          Your latest chess.com rating is {rating}{rating < STRENGTH.min
            ? `, and ${STRENGTH.min} is as low as the engine goes`
            : ''}. The two scales aren’t the same, so adjust it after a game.
        {:else}
          This isn’t the same scale as chess.com’s, so adjust it after a game.
        {/if}
      </p>
      <div class="row">
        <button class="button primary" onclick={begin}>Start the game</button>
        <button class="button" onclick={onleave}>Back to the lesson</button>
      </div>
    {:else if phase === 'playing'}
      <Verdict
        kind={null}
        title={failed
          ? 'Stockfish stopped'
          : lookingBack
            ? 'Looking back'
            : yourTurn
              ? `Your move as ${capitalize(side)}`
              : 'Stockfish is thinking…'}
      >
        {#if failed}
          <p>Your game is still here.</p>
          <button class="button" onclick={() => void answerBack()}>Ask it again</button>
        {:else if lookingBack}
          <p>Go forward to the latest position to play on.</p>
        {:else}
          <p>Strength {strength}. The evaluation stays hidden until the game is over.</p>
        {/if}
      </Verdict>
      <div class="row">
        <button class="button" onclick={takeBack} disabled={!canTakeBack}>Take back</button>
        <button class="button" onclick={begin} disabled={thinking}>Start again</button>
        <button class="button" onclick={resign} disabled={thinking}>Resign</button>
      </div>
      <MoveList moves={played.moves} {at} onselect={go} />
    {:else}
      {#if explorer.exploring}
        <SideLine {explorer} home="the game" onleave={() => explorer.leave()} />
      {:else}
        <Verdict
          kind={ending?.winner === side ? 'best' : null}
          celebrate={ending?.winner === side}
          title={result}
        >
          {#if moves.length === start.length}
            <p>No moves were played.</p>
          {:else if analysisFailed}
            <p>The chess engine stopped before it could look back at the game.</p>
            <button class="button" onclick={lookBack}>Try again</button>
          {:else if !analysis}
            <p role="status">Looking back at the game…</p>
          {:else if turning.length === 0}
            <p>You made no real mistakes.</p>
          {:else}
            <p>Where it turned:</p>
            <ul>
              {#each turning as move (move.ply)}
                {const instead = $derived(better(move))}
                <li>
                  <button class="button" onclick={() => go(move.ply + 1)}>{nameOf(move)}</button>
                  <span>
                    gave away {Math.round(move.loss)} points of win chance{instead
                      ? `. Better was ${instead}.`
                      : '.'}
                  </span>
                </li>
              {/each}
            </ul>
          {/if}
        </Verdict>
      {/if}
      <div class="row">
        <button class="button primary" onclick={setUp}> Play it again </button>
        <button class="button" onclick={onleave}>Back to the lesson</button>
      </div>
      {#if analysis}
        <WinGraph moves={judged} color={side} current={at} onselect={go} />
      {/if}
      <EngineLines {explorer} />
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
  .strength {
    display: grid;
    gap: 0.4rem;
    max-width: 28rem;
  }
  .strength strong {
    font-family: var(--display);
    font-size: 1.75rem;
  }
  input {
    width: 100%;
    height: 2rem;
    margin: 0;
    accent-color: var(--accent);
  }
  .ends {
    display: flex;
    justify-content: space-between;
    font-size: 0.875rem;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    align-items: center;
  }
  li + li {
    margin-top: 0.5rem;
  }
  li .button {
    background: var(--sheet);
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
