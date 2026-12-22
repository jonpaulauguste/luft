<script lang="ts">
  import PlayOn from '../lib/ui/PlayOn.svelte';
  import TrainTabs from '../lib/ui/TrainTabs.svelte';
</script>

<header class="page-head">
  <h1>Practise any opening</h1>
  <div class="head-row"><TrainTabs current="free" /></div>
</header>

<div class="sheet"><PlayOn /></div>
