<script lang="ts">
  let { name, size = 20 }: { name: string; size?: number } = $props();
</script>

<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <use href={'/art/icons.svg#' + name}></use>
</svg>
