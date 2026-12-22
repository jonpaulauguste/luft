<script lang="ts">
  import { untrack } from 'svelte';
  import { app } from '../lib/state/app.svelte';
  import { lessonDepth } from '../lib/state/depth.svelte';
  import { loadLesson } from '../lib/theory/lessons';
  import { planReview, subjectsFor, type ReviewItem } from '../lib/theory/review';
  import { capitalize } from '../lib/ui/format';
  import PlayLine from '../lib/ui/PlayLine.svelte';
  import SpotDrill from '../lib/ui/SpotDrill.svelte';
  import TrainTabs from '../lib/ui/TrainTabs.svelte';

  /** Settled when the review starts, so it doesn't grow while you work through it. */
  let plan = $state.raw<ReviewItem[] | null>(null);
  let at = $state(0);
  let failed = $state(false);
  const item = $derived(plan?.[at]);
  const own = $derived(app.repertoire.length > 0);

  async function begin() {
    plan = null;
    at = 0;
    failed = false;
    try {
      const subjects = subjectsFor(app.repertoire, app.chosenReports, app.cards);
      const loaded = await Promise.all(
        subjects.map(async ({ lesson, side }) => ({ lesson: await loadLesson(lesson), side })),
      );
      plan = planReview(loaded, app.chosenReports, app.cards, Date.now());
    } catch {
      failed = true;
    }
  }
  untrack(() => void begin());
  const next = () => (at += 1);
</script>

<header class="page-head">
  <h1>Review your openings</h1>
  <div class="head-row">
    <TrainTabs current="openings" />
    {#if item}
      <p>
        <strong>{at + 1} of {plan!.length}.</strong>
        {item.lesson.name} with {capitalize(item.kind === 'line' ? item.side : item.spot.side)}
      </p>
    {/if}
  </div>
</header>

<div class="sheet">
  {#if failed}
    <div class="empty stack">
      <p class="error" role="alert">Couldn’t load your openings.</p>
      <button class="button primary" onclick={begin}>Try again</button>
    </div>
  {:else if !plan}
    <p class="soft" role="status">Getting your review ready…</p>
  {:else if item}
    {#key at}
      {#if item.kind === 'line'}
        <PlayLine
          lesson={item.lesson}
          depth={lessonDepth.moves}
          only={{ line: item.line, side: item.side }}
          onnext={next}
        />
      {:else}
        <SpotDrill lesson={item.lesson} spot={item.spot} onnext={next} />
      {/if}
    {/key}
  {:else if plan.length > 0}
    <div class="empty stack">
      <h2>That’s today’s review</h2>
      <p>What you missed comes back in ten minutes, the rest after longer and longer breaks.</p>
      <div class="row">
        <button class="button primary" onclick={begin}>Go again</button>
        <a class="button" href="#/train/free">Practise any opening</a>
        <a class="button" href="#/openings">See your openings</a>
      </div>
    </div>
  {:else if own}
    <div class="empty stack">
      <h2>You’re done for now</h2>
      <p>You know every line in your repertoire. They come back after longer and longer breaks.</p>
      <div class="row">
        <a class="button primary" href="#/train/free">Practise any opening</a>
        <a class="button" href="#/openings">Add another opening</a>
      </div>
    </div>
  {:else}
    <div class="empty stack">
      <h2>Nothing to review yet</h2>
      <p>
        Add an opening to your repertoire and its lines come up here, a few each day. Places where
        you leave a lesson in your own games turn up too.
      </p>
      <div class="row">
        <a class="button primary" href="#/openings">Choose an opening</a>
        <a class="button" href="#/train/free">Practise any opening</a>
      </div>
    </div>
  {/if}
</div>
