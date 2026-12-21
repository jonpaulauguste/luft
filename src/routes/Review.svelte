<script lang="ts">
  import { untrack } from 'svelte';
  import { lineToText, replay } from '../lib/analysis/position';
  import { explainMove } from '../lib/coach/review';
  import { app } from '../lib/state/app.svelte';
  import Board from '../lib/ui/Board.svelte';
  import { capitalize, describeResult, formatDate } from '../lib/ui/format';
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
    if (startPly !== null) position = startPly;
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
        })
      : null,
  );
  const arrows = $derived.by(() => {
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

  const go = (to: number) => (position = Math.min(last, Math.max(0, to)));
  const nextMistake = $derived(report?.yours.find((mistake) => mistake.move.ply + 1 > at));

  function onkeydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
      return;
    const target = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    go(target);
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
  <div class="empty stack">
    <h1>This game isn’t here</h1>
    <p>It may belong to another account, or its data was removed.</p>
    <a class="button" href="#/games">See your games</a>
  </div>
{:else}
  <div class="page-head">
    <div>
      <h1>{describeResult(game)} against {game.opponent}</h1>
      <p class="soft">
        {game.opening}. {capitalize(game.timeClass)}, {formatDate(game.endTime)}. You played
        {capitalize(game.color)} ({game.rating}), they were rated {game.opponentRating}.
        <a href={game.url} target="_blank" rel="noreferrer">Open on chess.com</a>
      </p>
    </div>
  </div>

  <div class="layout">
    <div class="board">
      <Board
        fen={played.fens[at]!}
        orientation={game.color}
        lastMove={at > 0 ? game.moves[at - 1] : null}
        {arrows}
        label="Position {at === 0
          ? 'at the start'
          : `after move ${played.moves[at - 1]!.number}, ${played.moves[at - 1]!.san}`}. FEN {played
          .fens[at]}"
      />
      <div class="row controls">
        <button class="button" onclick={() => go(at - 1)} disabled={at === 0}>Back</button>
        <button class="button" onclick={() => go(at + 1)} disabled={at === last}>Forward</button>
        {#if nextMistake}
          <button class="button primary" onclick={() => go(nextMistake.move.ply + 1)}>
            Next mistake
          </button>
        {/if}
      </div>
    </div>

    <div class="side">
      <section class="advice" aria-live="polite">
        {#if !report}
          <h2>Not analyzed yet</h2>
          <p>
            {app.analyzingId === id
              ? 'The engine is working on this game now.'
              : 'Luft works from newest to oldest and will get to this game.'}
          </p>
        {:else if advice && move}
          <h2 class={move.severity}>{advice.headline}</h2>
          {#if advice.detail}<p>{advice.detail}</p>{/if}
          {#if advice.betterLine}<p><strong>Better:</strong> {advice.betterLine}</p>{/if}
        {:else}
          <h2>
            {report.yours.length === 0 ? 'A clean game from you' : 'Step through your mistakes'}
          </h2>
          <p>Use the arrow keys, the graph or the move list to look at any position.</p>
        {/if}
        {#if analysis && at === last && analysis.positions[at]!.line.length > 0}
          <p class="soft">
            Play could have gone on {lineToText(played.fens[at]!, analysis.positions[at]!.line)}.
          </p>
        {/if}
      </section>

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
                aria-current={at === ply + 1 ? 'step' : undefined}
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
    </div>
  </div>
{/if}

<style>
  h1 {
    margin-bottom: 0.5rem;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: 2.5rem;
    align-items: start;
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
    gap: 0.5rem;
    align-content: start;
    min-height: 9rem;
  }
  .moves {
    position: relative;
    max-height: 18rem;
    overflow-y: auto;
    padding: 0.5rem;
    border-radius: var(--radius);
    background: var(--surface);
  }
  .moves li {
    display: grid;
    grid-template-columns: 2.5rem 1fr 1fr;
    align-items: center;
  }
  .moves button {
    min-height: 2rem;
    padding: 0.15rem 0.5rem;
    border: 0;
    border-radius: var(--radius);
    background: none;
    text-align: left;
    cursor: pointer;
  }
  .moves button:hover {
    background: var(--sunken);
  }
  .moves button[aria-current] {
    background: var(--luft);
    color: #10282f;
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
      gap: 1.5rem;
    }
    .board {
      width: 100%;
      max-width: 36rem;
    }
  }
</style>
