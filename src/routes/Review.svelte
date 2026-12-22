<script lang="ts">
  import { INITIAL_FEN } from 'chessops/fen';
  import { untrack } from 'svelte';
  import { lineToText, replay } from '../lib/analysis/position';
  import { explainMove } from '../lib/coach/review';
  import { app } from '../lib/state/app.svelte';
  import { Explorer } from '../lib/state/explorer.svelte';
  import AnalysisBoard from '../lib/ui/AnalysisBoard.svelte';
  import type { Badge } from '../lib/ui/badges';
  import EngineLines from '../lib/ui/EngineLines.svelte';
  import { capitalize, describeResult, formatDate } from '../lib/ui/format';
  import MoveInput from '../lib/ui/MoveInput.svelte';
  import SideLine from '../lib/ui/SideLine.svelte';
  import Verdict from '../lib/ui/Verdict.svelte';
  import WinGraph from '../lib/ui/WinGraph.svelte';

  interface Props {
    id: string;
    startPly: number | null;
  }
  const { id, startPly }: Props = $props();

  const game = $derived(app.games.find((candidate) => candidate.id === id));
  const report = $derived(app.reports.get(id));
  const analysis = $derived(app.analyses.get(id));
  const played = $derived(game ? replay(game.moves) : null);
  const last = $derived((played?.fens.length ?? 1) - 1);

  // Opened from a link, the wanted position can change while the same game stays open.
  let position = $state(untrack(() => startPly ?? 0));
  $effect(() => {
    const target = startPly;
    if (target !== null) untrack(() => go(target));
  });
  const at = $derived(Math.min(position, last));

  const move = $derived(at > 0 ? report?.moves[at - 1] : undefined);
  const advice = $derived(
    move && analysis && played
      ? explainMove({
          move,
          fenBefore: played.fens[at - 1]!,
          fenAfter: played.fens[at]!,
          before: analysis.positions[at - 1]!,
          after: analysis.positions[at]!,
          yours: move.color === game!.color,
        })
      : null,
  );

  /** The last move has been taken back, so you can look for a better one. */
  let retrying = $state(false);
  const base = $derived(retrying ? at - 1 : at);
  const explorer = new Explorer(() => ({
    fen: played?.fens[base] ?? INITIAL_FEN,
    saved: analysis?.positions[base],
    you: game?.color ?? 'white',
    open: true,
  }));
  const away = $derived(retrying || explorer.exploring);

  function takeBack() {
    explorer.leave();
    retrying = true;
  }
  function playBetter() {
    takeBack();
    explorer.playOut(analysis!.positions[at - 1]!.line);
  }
  function backToGame() {
    explorer.leave();
    retrying = false;
  }

  const lastMove = $derived(explorer.lastMove ?? (base > 0 ? game!.moves[base - 1]! : null));
  const badge = $derived.by((): { square: string; kind: Badge } | null => {
    if (!lastMove) return null;
    const square = lastMove.slice(2, 4);
    if (explorer.lastMove) {
      const { verdict } = explorer;
      const kind = verdict?.best ? 'best' : verdict?.severity;
      return kind ? { square, kind } : null;
    }
    return !retrying && move?.severity ? { square, kind: move.severity } : null;
  });
  const arrows = $derived.by(() => {
    if (away) return [];
    const best = move?.severity ? analysis?.positions[at - 1]?.line[0] : undefined;
    return best ? [{ uci: best, brush: 'green' as const }] : [];
  });
  const rows = $derived.by(() => {
    const moves = played?.moves ?? [];
    return Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => ({
      number: i + 1,
      plies: [i * 2, i * 2 + 1].filter((ply) => ply < moves.length),
    }));
  });

  function go(to: number) {
    backToGame();
    position = Math.min(last, Math.max(0, to));
  }
  function back() {
    if (explorer.exploring) explorer.step(-1);
    else go(at - 1);
  }
  function forward() {
    if (explorer.exploring) explorer.step(1);
    else if (retrying) backToGame();
    else go(at + 1);
  }
  const nextMistake = $derived(report?.yours.find((mistake) => mistake.move.ply + 1 > at));

  function onkeydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
      return;
    const act = {
      ArrowLeft: back,
      ArrowRight: forward,
      Home: () => go(0),
      End: () => go(last),
      Escape: backToGame,
    }[event.key];
    // An open dialog handles its own keys.
    if (!act || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    act();
  }

  let list = $state<HTMLElement>();
  $effect(() => {
    const button = list?.querySelector<HTMLElement>(`[data-position="${at}"]`);
    if (!list || !button) return;
    // Scroll only the list. scrollIntoView would move the whole page on a phone.
    list.scrollTop = button.offsetTop - list.clientHeight / 2;
  });
</script>

<svelte:window {onkeydown} />

{#if !game || !played}
  <header class="page-head"><h1>This game isn’t here</h1></header>
  <div class="sheet stack">
    <p>It may belong to another account, or its data was removed.</p>
    <a class="button" href="#/games">See your games</a>
  </div>
{:else}
  <header class="page-head">
    <h1>{describeResult(game)} against {game.opponent}</h1>
    <p class="soft">
      {game.opening}. {capitalize(game.timeClass)}, {formatDate(game.endTime)}. You played
      {capitalize(game.color)} ({game.rating}), they were rated {game.opponentRating}.
      <a href={game.url} target="_blank" rel="noreferrer">Open on chess.com</a>
    </p>
  </header>

  <div class="sheet layout">
    <div class="board">
      <AnalysisBoard
        {explorer}
        orientation={game.color}
        {lastMove}
        {arrows}
        {badge}
        onmove={(uci) => explorer.play(uci)}
        label="{explorer.exploring
          ? 'A position you’re trying out'
          : base === 0
            ? 'Position at the start'
            : `Position after move ${played.moves[base - 1]!.number}, ${played.moves[base - 1]!.san}`}. FEN {explorer.fen}"
      />
      <div class="row controls">
        <button
          class="button"
          onclick={back}
          disabled={explorer.exploring ? explorer.line.at === 0 : at === 0}
        >
          Back
        </button>
        <button
          class="button"
          onclick={forward}
          disabled={explorer.exploring
            ? explorer.line.at === explorer.line.moves.length
            : at === last && !retrying}
        >
          Forward
        </button>
        {#if nextMistake}
          <button class="button primary" onclick={() => go(nextMistake.move.ply + 1)}>
            Next mistake
          </button>
        {/if}
      </div>
    </div>

    <div class="side">
      <div class="advice">
        {#if explorer.exploring}
          <SideLine {explorer} home="the game" onleave={backToGame} />
        {:else if retrying && move}
          <Verdict kind={null} title="Find something better than {move.san}">
            <p>Play any move on the board and see how it compares.</p>
            <div class="row">
              <button class="button primary" onclick={playBetter}>Show me</button>
              <button class="button inset" onclick={backToGame}>Back to the game</button>
            </div>
          </Verdict>
        {:else if !report}
          <Verdict kind={null} title="Not analyzed yet">
            <p>
              {app.analyzingId === id
                ? 'The engine is working on this game now.'
                : 'Luft works from newest to oldest and will get to this game.'}
            </p>
          </Verdict>
        {:else if advice && move}
          <Verdict kind={move.severity} title={advice.headline}>
            {#if advice.detail}<p>{advice.detail}</p>{/if}
            {#if advice.betterLine}<p><strong>Better:</strong> {advice.betterLine}</p>{/if}
            {#if move.severity}
              <div class="row">
                <button class="button inset" onclick={takeBack}>Try another move</button>
                <button class="button inset" onclick={playBetter}>Play the better line</button>
              </div>
            {/if}
          </Verdict>
        {:else}
          <Verdict
            kind={null}
            title={report.yours.length === 0
              ? 'A clean game from you'
              : 'Step through your mistakes'}
          >
            <p>
              Use the arrow keys, the graph or the move list to look at any position. You can play
              your own moves on the board at any point.
            </p>
          </Verdict>
        {/if}
        {#if analysis && !away && at === last && analysis.positions[at]!.line.length > 0}
          <p class="soft">
            Play could have gone on {lineToText(played.fens[at]!, analysis.positions[at]!.line)}.
          </p>
        {/if}
      </div>

      <EngineLines {explorer} />

      {#if report}
        <WinGraph moves={report.moves} color={game.color} current={at} onselect={go} />
      {/if}

      <ol class="moves" bind:this={list} aria-label="Moves">
        {#each rows as row (row.number)}
          <li>
            <span class="soft numeric">{row.number}.</span>
            {#each row.plies as ply (ply)}
              {const judged = $derived(report?.moves[ply])}
              <button
                data-position={ply + 1}
                aria-current={at === ply + 1 && !away ? 'step' : undefined}
                onclick={() => go(ply + 1)}
              >
                {played.moves[ply]!.san}{#if judged?.severity}<span class={judged.severity}>
                    {{ blunder: '??', mistake: '?', inaccuracy: '?!' }[judged.severity]}<span
                      class="visually-hidden"
                    >
                      {judged.severity}
                    </span>
                  </span>{/if}
              </button>
            {/each}
          </li>
        {/each}
      </ol>

      <MoveInput
        fen={explorer.fen}
        label="Or type a move to try"
        button="Try move"
        onmove={(uci) => explorer.play(uci)}
      />
    </div>
  </div>
{/if}

<style>
  .page-head a {
    white-space: nowrap;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(20rem, 1fr);
    gap: 2.5rem;
    align-content: start;
    align-items: start;
  }
  /* Keeps the whole board and its buttons on screen. */
  .board {
    width: 100%;
    max-width: max(24rem, calc(100dvh - 6.5rem));
    margin-inline: auto;
  }
  .controls {
    margin-top: 1rem;
  }
  .side {
    display: grid;
    gap: 1.5rem;
    min-width: 0;
  }
  .advice {
    display: grid;
    gap: 0.75rem;
    align-content: start;
    min-height: 12rem;
  }
  .inset {
    background: var(--sheet);
  }
  .moves {
    position: relative;
    max-height: 18rem;
    overflow-y: auto;
    padding: 0.5rem;
    border-radius: 1rem;
    background: var(--sunken);
  }
  .moves li {
    display: grid;
    grid-template-columns: 2.5rem 1fr 1fr;
    align-items: center;
  }
  .moves button {
    min-height: 2rem;
    padding: 0.15rem 0.6rem;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .moves button:hover {
    background: var(--line);
  }
  .moves button[aria-current] {
    background: var(--luft);
    color: var(--on-luft);
    font-weight: 700;
  }
  .moves button[aria-current] span {
    color: inherit;
  }
  .moves button span {
    font-weight: 700;
  }
  @media (max-width: 1000px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
    }
    .board {
      max-width: 40rem;
    }
    .advice {
      min-height: 0;
    }
  }
</style>
