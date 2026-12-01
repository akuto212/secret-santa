<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { DrawTiming, Recipient } from '../shared/lobby.js';
  import GiftPhoto from './GiftPhoto.svelte';
  import HatReveal from './HatReveal.svelte';

  let { timing, now, recipient }: {
    timing: DrawTiming; now: number; recipient?: Recipient;
  } = $props();
  const settled = untrack(() => now >= timing.revealAt + 850);
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = $state(preference.matches);
  const count = $derived(Math.ceil((timing.countdownEndsAt - now) / 1000));

  onMount(() => {
    const update = () => { reducedMotion = preference.matches; };
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  });
</script>

<section class="draw-overlay" aria-label="Жеребьёвка" class:settled>
  {#if count > 0}
    {#key count}
      <div class="countdown" role="status" aria-label={'До жеребьёвки: ' + count}>
        <svg viewBox="0 0 324 316" fill="none" aria-hidden="true">
          <path d="m161 11-2 23m95 33 19-17m20 104 25-2m-56 103 20 18m-122 17 2 21M53 264l20-13M7 155l25 3m21-99 18 20" />
        </svg>
        <span aria-hidden="true">{count}</span>
      </div>
    {/key}
  {:else}
    <div class="result-area">
      {#if recipient}
        <h1 class="result-heading">Ты даришь подарок</h1>
      {/if}

      {#if settled || reducedMotion}
        {#if recipient}
          <div class="static-photo"><GiftPhoto {recipient} /></div>
        {:else}
          <p class="muted" role="status">Открываем результат…</p>
        {/if}
      {:else}
        <HatReveal {timing} {now} {recipient} />
        {#if now >= timing.revealAt + 850 && !recipient}
          <p class="muted result-pending" role="status">Открываем результат…</p>
        {/if}
      {/if}
    </div>
  {/if}
  <span class="sr-only" aria-live="polite">
    {recipient ? `Ты даришь подарок. Получатель — ${recipient.name}` : ''}
  </span>
</section>

<style>
  .draw-overlay {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    z-index: 5;
    overflow: auto;
    padding: 1.15rem;
    background: rgb(11 11 13 / .64);
    animation: appear .38s ease-out both;
  }

  .draw-overlay.settled { animation: none; }

  .countdown {
    position: relative;
    display: grid;
    place-items: center;
    width: min(66vw, 22rem, 68svh);
    aspect-ratio: 1;
    color: var(--accent);
    animation: count-in .8s cubic-bezier(.17, .7, .27, 1) both;
  }

  .countdown span {
    font: 700 min(42vw, 14rem, 46svh)/1 var(--heading-font);
    letter-spacing: -.08em;
    padding-right: .07em;
  }

  .countdown svg {
    position: absolute;
    inset: 0;
    width: 100%;
    stroke: currentColor;
    stroke-width: 4.2;
    stroke-linecap: round;
  }

  .result-area {
    position: relative;
    display: grid;
    place-items: center;
    min-width: 0;
  }

  .result-heading {
    position: absolute;
    z-index: 4;
    top: 0;
    margin: 0;
    width: 100%;
    text-align: center;
    font: 700 clamp(.85rem, 3vw, 1.25rem)/1.3 var(--heading-font);
    animation: appear .55s .2s ease-out both;
  }

  .static-photo {
    width: min(56vw, 20.5rem, 53svh);
    margin: 3.8rem auto 1.15rem;
    transform: rotate(-5deg);
  }

  .result-pending { position: absolute; bottom: 0; text-align: center; }

  @keyframes appear {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  @keyframes count-in {
    from { opacity: 0; transform: scale(.87) rotate(-4deg); }
    37%, to { opacity: 1; transform: scale(1) rotate(0); }
  }

  @media (prefers-reduced-motion: reduce) {
    .draw-overlay, .countdown, .result-heading { animation: none; }
  }
</style>
