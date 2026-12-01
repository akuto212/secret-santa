<script lang="ts">
  import type { Recipient } from '../shared/lobby.js';

  let { recipient }: { recipient: Recipient } = $props();
</script>

<figure class="gift-photo paper-texture">
  <img src={recipient.photo} alt="" decoding="async" />
  <figcaption>
    <span>{recipient.name}</span>
    <svg aria-hidden="true" viewBox="0 0 174 20" preserveAspectRatio="none">
      <path d="M3 16C44 4 119-1 170 8M18 17C66 12 111 11 140 13" />
    </svg>
  </figcaption>
</figure>

<style>
  .gift-photo {
    position: relative;
    isolation: isolate;
    display: block;
    background: var(--paper);
    color: var(--bg);
    width: 100%;
    padding: 5%;
    padding-bottom: 6%;
    margin: 0;
    border-radius: 2px 3px 1px 2px;
    box-shadow: .14rem .45rem 1.6rem #0009;
  }

  img {
    display: block;
    width: 100%;
    aspect-ratio: 1;
    object-fit: cover;
    background: #d3cbbb;
  }

  figcaption {
    position: relative;
    font: 700 clamp(1.6rem, 7vmin, 3.2rem)/.97 var(--script-font);
    text-align: center;
    margin: .13em 0 .11em;
    min-height: 1em;
    overflow-wrap: anywhere;
  }

  figcaption svg {
    display: block;
    width: 74%;
    height: .4em;
    margin: -.1em auto 0;
    stroke: #66870e;
    stroke-width: 2.75;
    stroke-linecap: round;
    fill: none;
  }
</style>
