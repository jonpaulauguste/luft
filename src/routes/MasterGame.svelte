<script lang="ts">
  import { INITIAL_FEN } from 'chessops/fen';
  import { untrack } from 'svelte';
  import { severityOf, type JudgedMove } from '../lib/analysis/judge';
  import { surnameOf } from '../lib/masters/filter.svelte';
  import { chancesOf, loadGames, movesOf, type MasterGame } from '../lib/masters/games';
  import type { PlayerId } from '../lib/masters/players';
  import { Explorer } from '../lib/state/explorer.svelte';
  import AnalysisBoard from '../lib/ui/AnalysisBoard.svelte';
  import EngineLines from '../lib/ui/EngineLines.svelte';
  import { formatDay } from '../lib/ui/format';
  import { lessonsIn } from '../lib/theory/lessons';
  import MoveList from '../lib/ui/MoveList.svelte';
  import SideLine from '../lib/ui/SideLine.svelte';
  import WinGraph from '../lib/ui/WinGraph.svelte';

  const { player, id }: { player: PlayerId; id: string } = $props();

  let game = $state.raw<MasterGame | null>(null);
  let missing = $state<'loading' | 'failed' | 'unknown'>('loading');
  async function load() {
    missing = 'loading';
    try {
      game = (await loadGames(player)).find((candidate) => candidate.id === id) ?? null;
      if (!game) missing = 'unknown';
    } catch {
      missing = 'failed';
    }
  }
  untrack(load);

  const played = $derived(game ? movesOf(game) : null);
  const lesson = $derived(played ? lessonsIn(played.fens).at(-1) : undefined);
  const last = $derived((played?.moves.length ?? 0) as number);
  let at = $state(0);
  let flipped = $state(false);
  const color = $derived(game?.color ?? 'white');
  const orientation = $derived(flipped ? (color === 'white' ? 'black' : 'white') : color);

  const judged = $derived.by((): JudgedMove[] => {
    if (!game?.chances || !played) return [];
    // Roughly White's edge at the start, which the archive leaves out.
    const chances = [52, ...chancesOf(game)];
    return played.moves.map((move, ply) => {
      const mine = (value: number) => (move.color === 'white' ? value : 100 - value);
      const [before, after] = [mine(chances[ply]!), mine(chances[ply + 1]!)];
      const loss = Math.max(0, before - after);
      return { ...move, ply, before, after, loss, severity: severityOf(loss) };
    });
  });
  const turningPoint = $derived(
    judged.find((move) => move.ply >= at && move.severity && move.severity !== 'inaccuracy'),
  );

  const explorer = new Explorer(() => ({
    fen: played?.fens[at] ?? INITIAL_FEN,
    you: color,
    open: true,
  }));
  const lastMove = $derived(explorer.lastMove ?? played?.moves[at - 1]?.uci ?? null);

  function go(to: number) {
    explorer.leave();
    at = Math.min(last, Math.max(0, to));
  }
  const back = () => (explorer.exploring ? explorer.step(-1) : go(at - 1));
  const forward = () => (explorer.exploring ? explorer.step(1) : go(at + 1));

  function onkeydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
    const act = {
      ArrowLeft: back,
      ArrowRight: forward,
      Home: () => go(0),
      End: () => go(last),
      Escape: () => explorer.leave(),
    }[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  }

  const RESULT = { w: '1–0', b: '0–1', d: '½–½' };
  const HOW = { w: 'White won', b: 'Black won', d: 'Draw' };
</script>

<svelte:window {onkeydown} />

{#if !game || !played}
  <header class="page-head"><h1>Master game</h1></header>
  <div class="sheet stack">
    {#if missing === 'loading'}
      <p class="soft" role="status">Loading the game…</p>
    {:else if missing === 'failed'}
      <p class="error" role="alert">Couldn’t load this game.</p>
      <button class="button" onclick={load}>Try again</button>
    {:else}
      <p>This game isn’t in the collection.</p>
      <a class="button" href="#/masters/{player}">See all games</a>
    {/if}
  </div>
{:else}
  <header class="page-head">
    <h1>{surnameOf(game.white)} against {surnameOf(game.black)}</h1>
    <p class="soft">
      {game.event}{game.round ? `, round ${game.round}` : ''}, {formatDay(game.date)}. {game.white}
      ({game.whiteElo}) had White, {game.black} ({game.blackElo}) had Black.
      <a href="#/masters/{player}">All games</a>
    </p>
  </header>

  <div class="sheet layout">
    <div class="board">
      <AnalysisBoard
        {explorer}
        {orientation}
        {lastMove}
        onmove={(uci) => explorer.play(uci)}
        label="{explorer.exploring
          ? 'A position you’re trying out'
          : at === 0
            ? 'Position at the start'
            : `Position after move ${played.moves[at - 1]!.number}, ${played.moves[at - 1]!.san}`}. FEN {explorer.fen}"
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
          class="button primary"
          onclick={forward}
          disabled={explorer.exploring
            ? explorer.line.at === explorer.line.moves.length
            : at === last}
        >
          Forward
        </button>
        {#if turningPoint}
          <button class="button" onclick={() => go(turningPoint.ply + 1)}>
            Next turning point
          </button>
        {/if}
        <button class="button" onclick={() => (flipped = !flipped)}>Flip board</button>
      </div>
    </div>

    <div class="side">
      {#if explorer.exploring}
        <SideLine {explorer} home="the game" onleave={() => explorer.leave()} />
      {:else}
        <div class="facts">
          <span class="score display">{RESULT[game.result]}</span>
          <div>
            <h2>{game.opening || 'Unknown opening'}</h2>
            <p class="soft">{HOW[game.result]} after {played.moves.at(-1)!.number} moves.</p>
            {#if lesson}
              <a href="#/openings/{lesson.id}">Learn the {lesson.name}</a>
            {/if}
          </div>
        </div>
      {/if}
      <EngineLines {explorer} />
      {#if judged.length > 0}
        <WinGraph
          moves={judged}
          {color}
          current={at}
          onselect={go}
          label="{surnameOf(color === 'white' ? game.white : game.black)}’s win chance"
          both
        />
      {/if}
      <MoveList
        moves={played.moves}
        at={explorer.exploring ? null : at}
        severities={judged.map((move) => move.severity)}
        onselect={go}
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
  .facts {
    display: flex;
    gap: 1rem;
    align-items: center;
  }
  .score {
    flex: none;
    padding: 0.35em 0.5em;
    border-radius: 0.35em;
    background: var(--raised);
    font-size: 1.75rem;
  }
  h2 {
    font-size: 1.5rem;
  }
  @media (max-width: 1000px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
    }
    .board {
      max-width: 40rem;
    }
  }
</style>
