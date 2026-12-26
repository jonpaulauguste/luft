<script lang="ts">
  import { INITIAL_FEN } from 'chessops/fen';
  import { untrack } from 'svelte';
  import { clockBefore, secondsSpent, wasHasty } from '../lib/analysis/clock';
  import { materialLead } from '../lib/analysis/material';
  import { lineToText, replay } from '../lib/analysis/position';
  import { startingSeconds } from '../lib/analysis/tags';
  import { explainMove } from '../lib/coach/review';
  import { app } from '../lib/state/app.svelte';
  import { engineView, Explorer } from '../lib/state/explorer.svelte';
  import AnalysisBoard from '../lib/ui/AnalysisBoard.svelte';
  import type { Badge } from '../lib/ui/badges';
  import EngineLines from '../lib/ui/EngineLines.svelte';
  import {
    capitalize,
    describeResult,
    describeSpent,
    formatClock,
    formatDate,
  } from '../lib/ui/format';
  import { onKeys } from '../lib/ui/keys';
  import MoveList from '../lib/ui/MoveList.svelte';
  import PlayerStrip from '../lib/ui/PlayerStrip.svelte';
  import SideLine from '../lib/ui/SideLine.svelte';
  import Verdict from '../lib/ui/Verdict.svelte';
  import WinGraph from '../lib/ui/WinGraph.svelte';
  import type { Color, Game } from '../lib/types';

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

  /** Worth saying when a few more seconds were there to be had. */
  const hurried = $derived(
    move?.severity && move.color === game!.color && wasHasty(game!, move.ply)
      ? `You played it in ${describeSpent(secondsSpent(game!, move.ply)!)}, with ${formatClock(clockBefore(game!, move.ply)!)} on your clock.`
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
    if (!move || (!move.severity && move.color !== game!.color)) return [];
    const best = analysis?.positions[at - 1]?.line[0];
    return best && best !== move.uci ? [{ uci: best, brush: 'green' as const }] : [];
  });

  const lead = $derived(materialLead(explorer.fen));
  /** Whose turn it is in the game. Nobody's once it has ended on the board. */
  const turn = $derived(played?.end && base === last ? null : base % 2 === 0 ? 'white' : 'black');
  /** What a side's clock showed at this point in the game. Null if chess.com didn't say. */
  function clockOf({ clocks, timeControl }: Game, color: Color): number | null {
    const first = color === 'white' ? 0 : 1;
    if (base <= first) return clocks[first] === null ? null : startingSeconds(timeControl);
    return clocks[base - 1 - ((base - 1 - first) % 2)] ?? null;
  }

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

  const onkeydown = onKeys({
    ArrowLeft: back,
    ArrowRight: forward,
    Home: () => go(0),
    End: () => go(last),
    Escape: backToGame,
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
      <span class="about">
        {game.opening}. {capitalize(game.timeClass)}, {formatDate(game.endTime)}. You played
        {capitalize(game.color)}.
      </span>
      <a href={game.url} target="_blank" rel="noreferrer">Open on chess.com</a>
    </p>
  </header>

  {#snippet player(color: Color, name: string, rating: number)}
    <div class="player">
      <PlayerStrip
        {color}
        {name}
        {rating}
        lead={color === 'white' ? lead : -lead}
        clock={explorer.exploring ? null : clockOf(game, color)}
        toMove={color === turn}
      />
    </div>
  {/snippet}

  <div class={{ sheet: true, layout: true, bare: !engineView.shown }}>
    <div class="board">
      {@render player(
        game.color === 'white' ? 'black' : 'white',
        game.opponent,
        game.opponentRating,
      )}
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
      {@render player(game.color, app.username!, game.rating)}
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
              {app.analyzing.includes(id)
                ? 'The engine is working on this game now.'
                : 'Luft works from newest to oldest and will get to this game.'}
            </p>
          </Verdict>
        {:else if advice && move}
          <Verdict kind={move.severity} title={advice.headline}>
            {#if advice.detail}<p>{advice.detail}</p>{/if}
            {#if hurried}<p>{hurried}</p>{/if}
            {#if advice.betterLine}<p>
                <strong>{move.severity ? 'Better' : 'Best line'}:</strong>
                {advice.betterLine}
              </p>{/if}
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

      <MoveList
        moves={played.moves}
        at={away ? null : at}
        severities={report?.moves.map((judged) => judged.severity)}
        onselect={go}
      />
    </div>
  </div>
{/if}

<style>
  .page-head {
    gap: 0.25rem;
    padding-block: 1rem 0.9rem;
  }
  h1 {
    font-size: 1.75rem;
  }
  .page-head a {
    white-space: nowrap;
  }
  .layout {
    /* What the evaluation bar and its gap take up to the left of the squares. */
    --bar: 2.7rem;
    /* As big as the board can be with the header, both players and the buttons on screen. */
    --fit: max(20rem, calc(100dvh - 15.75rem));
    display: grid;
    grid-template-columns: minmax(0, calc(var(--fit) + var(--bar))) minmax(
        clamp(20rem, 32%, 26rem),
        1fr
      );
    gap: 2.5rem;
    align-content: start;
    align-items: start;
    padding-top: 1rem;
  }
  /* Whole squares only, so the players end where the squares do. */
  @supports (width: round(down, 1px, 1px)) {
    .layout {
      --fit: calc(round(down, max(20rem, 100dvh - 15.75rem), 8px) + 0.5px);
    }
  }
  .bare {
    --bar: 0rem;
  }
  .board {
    width: 100%;
    margin-inline: auto;
  }
  .player {
    padding: 0.15rem 0 0.15rem var(--bar);
  }
  .controls {
    margin-top: 0.4rem;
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
  @media (min-width: 1001px) {
    /* One line however long the opening's name is, so the board always fits below. */
    .page-head p {
      display: flex;
      gap: 0.5rem;
    }
    .about {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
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
  /* The board gets the whole width of a phone, with the bar above it. */
  @media (max-width: 640px) {
    .player {
      margin-inline: calc(-1 * var(--gutter));
      padding-inline: 0.6rem;
    }
  }
</style>
