<script lang="ts">
  import { moveToSan, replay } from '../analysis/position';
  import { nextCard } from '../coach/training';
  import { app } from '../state/app.svelte';
  import { Explorer } from '../state/explorer.svelte';
  import { Walk } from '../state/walk.svelte';
  import type { Lesson } from '../theory/lessons';
  import { COMMON } from '../theory/practice';
  import type { WeakSpot } from '../theory/review';
  import AnalysisBoard from './AnalysisBoard.svelte';
  import EngineLines from './EngineLines.svelte';
  import { capitalize, count, plyLabel } from './format';
  import { onKeys } from './keys';
  import LookingBack from './LookingBack.svelte';
  import SideLine from './SideLine.svelte';
  import Steps from './Steps.svelte';
  import Verdict from './Verdict.svelte';

  interface Props {
    lesson: Lesson;
    spot: WeakSpot;
    onnext: () => void;
  }
  const { lesson, spot, onnext }: Props = $props();

  let outcome = $state<'right' | 'playable' | 'wrong' | 'shown' | null>(null);
  let attempt = $state<string | null>(null);
  /** Only the first try counts towards your progress. */
  let recorded = false;

  const main = $derived(spot.answers[0]!);
  const move = $derived(main.line.moves[main.ply]!);
  const revealed = $derived(outcome === 'right' || outcome === 'shown');
  /** The moves that lead here, to look back over. */
  const before = $derived(replay(main.line.moves.slice(0, main.ply).map(({ uci }) => uci))!);
  const walk: Walk = new Walk(
    () => main.ply,
    () => explorer,
  );
  const explorer = new Explorer(() => ({
    fen: walk.back ? before.fens[walk.ply]! : spot.fen,
    you: spot.side,
    open: revealed,
  }));
  /** The move that answers the drill is on the board, or nothing is. */
  const away = $derived(
    revealed &&
      explorer.exploring &&
      (walk.back || outcome !== 'right' || explorer.line.moves.join() !== attempt),
  );
  const previous = $derived(walk.ply > 0 ? main.line.moves[walk.ply - 1]! : null);
  const note = $derived(
    (attempt && spot.answers.find(({ uci }) => uci === attempt)) || spot.answers[0]!,
  );

  function record(success: boolean) {
    if (recorded) return;
    recorded = true;
    void app.saveCard(nextCard(spot.id, app.cards.get(spot.id), success, Date.now()));
  }
  function play(uci: string) {
    if (revealed) return explorer.play(uci);
    attempt = uci;
    const right = spot.answers.some((answer) => answer.uci === uci);
    // Strong players choosing it often makes it a fair answer, just not the lesson's.
    const san = moveToSan(spot.fen, uci);
    const chosen = move.also.find(([other]) => other === san)?.[1] ?? 0;
    if (!right && chosen >= COMMON * move.of) {
      outcome = 'playable';
      return;
    }
    record(right);
    outcome = right ? 'right' : 'wrong';
    if (right) explorer.play(uci);
  }
  function show() {
    walk.toLatest();
    record(false);
    attempt = null;
    outcome = 'shown';
  }
  function backToAnswer() {
    walk.toLatest();
    explorer.leave();
    if (outcome === 'right' && attempt) explorer.play(attempt);
  }
  const onkeydown = onKeys({
    ArrowLeft: walk.stepBack,
    ArrowRight: walk.stepForward,
    Escape: backToAnswer,
  });
  const idea = $derived(note.line.moves[note.ply]!.note);
  const said = $derived(attempt ? moveToSan(spot.fen, attempt) : null);
</script>

<svelte:window {onkeydown} />

<div class="layout">
  <div class="board">
    <AnalysisBoard
      {explorer}
      orientation={spot.side}
      lastMove={explorer.lastMove ?? previous?.uci ?? null}
      arrows={outcome === 'shown' && !explorer.exploring && !walk.back
        ? [{ uci: main.uci, brush: 'green' }]
        : []}
      onmove={revealed || !walk.back ? play : undefined}
      label="{capitalize(
        explorer.fen.split(' ')[1] === 'b' ? 'black' : 'white',
      )} to move. FEN {explorer.fen}"
    />
    <Steps
      onback={walk.stepBack}
      onforward={walk.stepForward}
      canBack={walk.canStepBack}
      canForward={walk.canStepForward}
    />
  </div>
  <div class="side">
    {#if away}
      <SideLine {explorer} home="the answer" onleave={backToAnswer} />
    {:else if walk.back}
      <LookingBack
        after={previous && plyLabel(walk.ply - 1, previous.san)}
        home={revealed ? 'the answer' : 'your move'}
        onleave={backToAnswer}
      />
    {:else}
      {#key `${attempt} ${outcome}`}
        <Verdict
          kind={outcome === 'right' ? 'best' : outcome === 'wrong' ? 'mistake' : null}
          celebrate={outcome === 'right'}
          title={outcome === 'right'
            ? `${said} is the lesson’s move`
            : outcome === 'wrong'
              ? `${said} isn’t it`
              : outcome === 'playable'
                ? `${said} is a real move here`
                : outcome === 'shown'
                  ? `The move is ${main.san}`
                  : `What does the lesson play as ${capitalize(spot.side)}?`}
        >
          {#if outcome === 'wrong'}<p>Look again, or see the answer.</p>{/if}
          {#if outcome === 'playable'}
            <p>Strong players choose it too. The lesson plays something else, so try again.</p>
          {/if}
          {#if revealed && idea}<p>{idea}</p>{/if}
          <p>
            In the {lesson.name} you left the lesson here in {count(
              spot.games.length,
              'game',
            )}{revealed
              ? `, playing ${spot.played.map(({ san, games }) => `${san} (${games})`).join(', ')}`
              : ''}.
          </p>
          {#if revealed}
            <p>
              {move.games} of {move.of} games between strong players went {move.san}{spot.loss >= 2
                ? `, and your choice gave away about ${Math.round(spot.loss)} points of win chance`
                : ''}.
            </p>
          {/if}
        </Verdict>
      {/key}
    {/if}
    {#if revealed}
      <div class="row">
        <button class="button primary" onclick={onnext}>Next</button>
        <a class="button" href="#/games/{spot.games[0]!.id}/{spot.games[0]!.ply + 1}">
          See it in your game
        </a>
        <a class="button" href="#/openings/{lesson.id}">Open the lesson</a>
      </div>
      <EngineLines {explorer} />
    {:else}
      <button class="button show" onclick={show}>Show the answer</button>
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
  .show {
    justify-self: start;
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
