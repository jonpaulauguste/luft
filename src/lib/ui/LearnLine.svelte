<script lang="ts">
  import { untrack } from 'svelte';
  import { replay } from '../analysis/position';
  import { Explorer } from '../state/explorer.svelte';
  import type { Lesson } from '../theory/lessons';
  import { upTo, type Depth } from '../theory/practice';
  import AnalysisBoard from './AnalysisBoard.svelte';
  import EngineLines from './EngineLines.svelte';
  import { count } from './format';
  import MoveList from './MoveList.svelte';
  import SideLine from './SideLine.svelte';

  interface Props {
    lesson: Lesson;
    depth: Depth;
    startLine: number;
    startAt: number;
    /** Starts a game against the engine from here. */
    onplayon: (line: number, at: number) => void;
  }
  const { lesson, depth, startLine, startAt, onplayon }: Props = $props();

  let chosen = $state(untrack(() => startLine));
  let wanted = $state(untrack(() => startAt));

  const line = $derived(lesson.lines[chosen]!);
  const moves = $derived(upTo(line, depth));
  const played = $derived(replay(moves.map((move) => move.uci))!);
  // Choosing fewer moves can leave you past the end.
  const at = $derived(Math.min(wanted, moves.length));
  const move = $derived(at > 0 ? moves[at - 1]! : null);
  const upcoming = $derived(moves[at]);
  /** The move is from a single game, not from shared theory. */
  const inGame = $derived(at > line.shared);
  const cut = $derived(moves.length < line.moves.length);

  const explorer = new Explorer(() => ({ fen: played.fens[at]!, you: lesson.side, open: true }));

  function go(to: number) {
    explorer.leave();
    wanted = Math.min(moves.length, Math.max(0, to));
  }
  function choose(index: number) {
    // Lines share their first moves, so pick up where this one goes its own way.
    const other = lesson.lines[index]!.moves;
    const fork = other.findIndex((candidate, i) => candidate.uci !== line.moves[i]?.uci);
    explorer.leave();
    chosen = index;
    wanted = Math.min(wanted, Math.max(0, fork));
  }
  const back = () => (explorer.exploring ? explorer.step(-1) : go(at - 1));
  const forward = () => (explorer.exploring ? explorer.step(1) : go(at + 1));
  function tryMove(uci: string) {
    if (!explorer.exploring && uci === upcoming?.uci) go(at + 1);
    else explorer.play(uci);
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
    const act = {
      ArrowLeft: back,
      ArrowRight: forward,
      Escape: () => explorer.leave(),
    }[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  }

  const percent = (part: number, whole: number) => {
    const share = (100 * part) / whole;
    return share > 0 && share < 1 ? 'under 1%' : `${Math.round(share)}%`;
  };
</script>

<svelte:window {onkeydown} />

<div class="layout">
  <div class="board">
    <AnalysisBoard
      {explorer}
      orientation={lesson.side}
      lastMove={explorer.lastMove ?? move?.uci ?? null}
      onmove={tryMove}
      label="{explorer.exploring
        ? 'A position you’re trying out'
        : move
          ? `Position after ${played.moves[at - 1]!.number}. ${move.san}`
          : 'Position at the start'}. FEN {explorer.fen}"
    />
  </div>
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
        : at === moves.length}
    >
      {upcoming && !explorer.exploring ? `Next: ${upcoming.san}` : 'Next'}
    </button>
  </div>

  <div class="side">
    {#if explorer.exploring}
      <SideLine {explorer} home="the lesson" onleave={() => explorer.leave()} />
    {:else}
      <div class="note" aria-live="polite">
        {#if move}
          <h2>{`${played.moves[at - 1]!.number}${at % 2 ? '.' : '…'} ${move.san}`}</h2>
          {#if move.note}<p class="idea">{move.note}</p>{/if}
          {#if inGame}
            <p class={{ soft: at > line.shared + 1 }}>
              {#if at === line.shared + 1}
                <strong>Theory splits here.</strong> From now on this follows
              {:else}
                From
              {/if}
              {#if line.model?.id}
                <a href="#/masters/{line.model.player}/{line.model.id}">{line.model.title}</a>.
              {:else}
                {line.model?.title}.
              {/if}
            </p>
          {:else if line.trap && move.games === 0}
            <p class="soft">Strong players don’t play this.</p>
          {:else}
            <p class="soft">
              {percent(move.games, move.of)} of strong players choose it here ({count(
                move.games,
                'game',
              )}), for example {move.example}.
              {#if move.also.length > 0}
                Others play {move.also
                  .map(([san, games]) => `${san} (${percent(games, move.of)})`)
                  .join(', ')}.
              {/if}
            </p>
          {/if}
        {:else}
          <h2>{line.name}</h2>
          <p class="idea">
            {lesson.tagline}
            {line.trap
              ? 'This one is a mistake to know about'
              : count(Math.ceil(moves.length / 2), 'move')}. Step through with Next, and try your
            own moves on the board whenever you like.
          </p>
        {/if}
        {#if at === moves.length && !line.trap}
          <p>
            {#if cut}
              That’s {depth} moves. This line goes on to move {Math.ceil(line.moves.length / 2)} if you
              want more.
            {:else if Math.ceil(line.moves.length / 2) < depth}
              {line.model
                ? 'The line stops here because the rest of that game is a poorer example.'
                : 'The line stops here because strong players’ games go different ways after this.'}
            {:else}
              That’s the whole line.
            {/if}
          </p>
          <div class="row">
            <a class="button" href="#/openings/{lesson.id}/play">Play it from memory</a>
            <button class="button" onclick={() => onplayon(chosen, at)}>Play on from here</button>
          </div>
        {/if}
      </div>
    {/if}

    <fieldset class="lines">
      <legend>Lines</legend>
      {#each lesson.lines as option, i (option.id)}
        <label class={{ trap: option.trap }}>
          <input type="radio" name="line" checked={i === chosen} onchange={() => choose(i)} />
          <span>{option.name}</span>
          <span class="length">
            {option.trap ? 'Trap' : count(Math.ceil(option.moves.length / 2), 'move')}
          </span>
        </label>
      {/each}
    </fieldset>

    <EngineLines {explorer} />
    <MoveList moves={played.moves} at={explorer.exploring ? null : at} onselect={go} />
  </div>
</div>

<style>
  .layout {
    display: grid;
    /* As large as the window's height allows, while the text keeps a readable width. */
    grid-template-columns: minmax(0, max(24rem, calc(100dvh - 8.5rem))) minmax(20rem, 1fr);
    grid-template-rows: auto 1fr;
    gap: 1.25rem 2.5rem;
    align-items: start;
  }
  .board {
    grid-row: span 2;
  }
  .side {
    display: grid;
    gap: 1.5rem;
    min-width: 0;
  }
  .note {
    display: grid;
    gap: 0.6rem;
  }
  .idea {
    font-size: 1.125rem;
  }
  .lines {
    display: grid;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    margin-bottom: 0.4rem;
    padding: 0;
    font-weight: 700;
  }
  .lines label {
    display: flex;
    gap: 0.75rem;
    align-items: baseline;
    justify-content: space-between;
    position: relative;
    padding: 0.5rem 0.75rem;
    border-radius: 0.6rem;
    cursor: pointer;
  }
  .lines label:hover {
    background: var(--sunken);
  }
  .lines input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: inherit;
  }
  .lines label:has(:checked) {
    background: var(--luft);
    color: var(--on-luft);
    font-weight: 700;
  }
  .lines label:has(:focus-visible) {
    outline: 3px solid currentColor;
    outline-offset: 2px;
  }
  .length {
    flex: none;
    color: var(--ink-soft);
    font-size: 0.875rem;
  }
  .trap .length {
    color: var(--mistake);
    font-weight: 700;
  }
  label:has(:checked) .length {
    color: inherit;
  }
  @media (max-width: 1000px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: none;
      gap: 1.25rem;
    }
    .board {
      grid-row: auto;
      width: 100%;
      max-width: 40rem;
      margin-inline: auto;
    }
  }
</style>
