<script lang="ts">
  import { untrack } from 'svelte';
  import type { DrawTiming, Recipient } from '../shared/lobby.js';
  import GiftPhoto from './GiftPhoto.svelte';

  let { timing, now, recipient }: {
    timing: DrawTiming; now: number; recipient?: Recipient;
  } = $props();
  const delay = untrack(() => Math.max(0, now - timing.countdownEndsAt));
  const duration = $derived(timing.revealAt - timing.countdownEndsAt + 850);
</script>

<div class="scene" style:--duration={duration + 'ms'} style:--delay={-delay + 'ms'}>
  <img class="hat upright" src="/art/hat-upright.webp" alt="" />
  <img class="hat open back" src="/art/hat-open.webp" alt="" />
  <div class="letter-window">
    <div class="letter">
      {#if recipient}
        <div class="letter-front"><GiftPhoto {recipient} /></div>
      {:else}
        <div class="letter-back paper-texture" aria-hidden="true">?</div>
      {/if}
    </div>
  </div>
  <img class="hat open brim" src="/art/hat-open.webp" alt="" />

  <svg class="marks" viewBox="0 0 400 352" fill="none" aria-hidden="true">
    <path d="M67 102 39 85m24 37-41-3m50 21-24 13M339 86l18-20m-10 43 34-11m-35 31 27 4M93 277l-20 23m229-31 16 24" />
  </svg>
</div>

<style>
  .scene {
    position: relative;
    width: min(84vw, 36rem, 78svh);
    aspect-ratio: 1;
    transform: translateY(3%);
  }

  .hat {
    display: block;
    position: absolute;
    width: 94%;
    left: 3%;
    bottom: 4%;
    user-select: none;
    transform-origin: 50% 77%;
    pointer-events: none;
  }

  .upright {
    z-index: 1;
    animation: upright var(--duration) linear var(--delay) both;
  }

  .open {
    animation: flipped var(--duration) linear var(--delay) both;
  }

  .back {
    z-index: 1;
    clip-path: polygon(0 0, 100% 0, 100% 38.2%, 91% 33.2%, 82% 31.2%, 73% 37.2%, 64% 41.2%, 53% 43.2%, 43% 43.2%, 34% 41.2%, 24% 38.2%, 17% 34.2%, 11% 37.2%, 0 41.2%);
  }

  .brim {
    z-index: 3;
    clip-path: polygon(0 41%, 11% 37%, 17% 34%, 24% 38%, 34% 41%, 43% 43%, 53% 43%, 64% 41%, 73% 37%, 82% 31%, 91% 33%, 100% 38%, 100% 100%, 0 100%);
  }

  .letter-window {
    position: absolute;
    inset: 0;
    z-index: 2;
    animation: letter-window var(--duration) linear var(--delay) both;
  }

  .letter {
    display: block;
    width: 57%;
    position: absolute;
    left: 48%;
    top: 12%;
    transform-origin: 50% 67%;
    animation: letter var(--duration) linear var(--delay) both;
  }

  .letter-back {
    isolation: isolate;
    display: grid;
    align-items: start;
    justify-items: center;
    padding-top: 21%;
    width: 100%;
    aspect-ratio: .81;
    background: var(--paper);
    border-radius: 2px 3px 1px 2px;
    color: var(--bg);
    box-shadow: .1rem .35rem 1rem #0006;
    font: 700 clamp(3rem, 12vmin, 7rem)/1 var(--heading-font);
  }

  .letter-front { animation: turn .68s cubic-bezier(.15, .55, .25, 1) both; }

  .marks {
    position: absolute;
    z-index: 4;
    inset: 5% 0 auto;
    width: 100%;
    stroke: var(--accent);
    stroke-width: 4.2;
    stroke-linecap: round;
    stroke-dasharray: 48;
    animation: marks var(--duration) linear var(--delay) both;
    pointer-events: none;
  }

  @keyframes upright {
    0% { opacity: 0; transform: translateY(12%) rotate(-7deg) scale(.93); }
    10% { opacity: 1; transform: translateY(0) rotate(-4deg); }
    19% { transform: translateY(-11%) rotate(5deg); }
    28% { transform: translateY(0) rotate(-4deg) scale(1.04, .94); }
    35% { transform: translateY(-2%) rotate(3deg); }
    39% { transform: translateX(-3%) rotate(-5deg); }
    42% { transform: translateX(3%) rotate(5deg); }
    45% { transform: translateX(-2%) rotate(-4deg); }
    48% { transform: translateX(2%) rotate(6deg); }
    51% { opacity: 1; transform: translateY(-3%) rotate(-3deg) rotateX(10deg); }
    58%, 100% { opacity: 0; transform: translateY(-10%) rotate(6deg) rotateX(84deg); }
  }

  @keyframes flipped {
    0%, 53% { opacity: 0; transform: translateY(-10%) rotate(6deg) rotateX(-82deg); }
    62% { opacity: 1; transform: translateY(0) rotate(-2deg) rotateX(0); }
    66% { transform: translateY(2%) rotate(1deg); }
    70%, 82% { opacity: 1; transform: translateY(0) rotate(0); }
    93%, 100% { opacity: 0; transform: translateY(14%) rotate(3deg); }
  }

  @keyframes letter {
    0%, 60% { opacity: 0; transform: translate(-50%, 65%) rotate(-6deg) scale(.28); }
    61% { opacity: 1; transform: translate(-50%, 62%) rotate(-6deg) scale(.29); }
    71% { opacity: 1; transform: translate(-50%, 24%) rotate(-10deg) scale(.59); }
    80% { transform: translate(-50%, -1%) rotate(8deg) scale(.91); }
    85% { transform: translate(-50%, -3%) rotate(3deg) scale(.97); }
    100% { opacity: 1; transform: translate(-50%, 0) rotate(-5deg) scale(1); }
  }

  @keyframes letter-window {
    0%, 74% { clip-path: inset(0 0 27%); }
    87%, 100% { clip-path: inset(-10% -10% -65%); }
  }

  @keyframes turn {
    0% { transform: perspective(34rem) rotateY(-87deg) scale(.98); }
    58% { transform: perspective(34rem) rotateY(11deg) scale(1.014); }
    100% { transform: perspective(34rem) rotateY(0) scale(1); }
  }

  @keyframes marks {
    0%, 84% { opacity: 0; stroke-dashoffset: 48; }
    90% { opacity: 1; stroke-dashoffset: 0; }
    97% { opacity: .8; }
    100% { opacity: 0; stroke-dashoffset: 0; }
  }
</style>
