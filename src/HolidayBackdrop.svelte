<script lang="ts">
  let { home }: { home: boolean } = $props();
</script>

<div class="backdrop" class:home aria-hidden="true">
  <div class="prop branch"><img src="/art/branch.webp" alt="" /></div>
  <div class="prop bauble"><img src="/art/bauble.webp" alt="" /></div>
  <div class="prop silver"><img src="/art/star.webp" alt="" /></div>
  <div class="prop candy"><img src="/art/candy.webp" alt="" /></div>
  <div class="prop present"><img src="/art/present.webp" alt="" /></div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: -1;
    opacity: .36;
  }

  .backdrop.home { opacity: 1; }

  .prop { position: absolute; width: var(--width); }
  .prop img {
    display: block;
    width: 100%;
    height: auto;
    filter: brightness(var(--light, .83));
    animation: drift var(--period, 12s) ease-in-out var(--delay, 0s) infinite alternate;
  }

  .branch {
    --width: clamp(14rem, 27vw, 29rem);
    --period: 15s;
    --turn: -43deg;
    --light: .65;
    left: -9%;
    top: 4%;
  }

  .bauble {
    --width: clamp(9rem, 15vw, 17rem);
    --period: 11s;
    --delay: -2s;
    --turn: 12deg;
    --light: .9;
    right: 3%;
    top: 10%;
  }

  .silver {
    --width: clamp(11rem, 20vw, 25rem);
    --period: 14s;
    --delay: -9s;
    --turn: -16deg;
    left: -5%;
    bottom: -5%;
  }

  .candy {
    --width: clamp(7rem, 13vw, 15rem);
    --period: 13s;
    --delay: -5s;
    --turn: 14deg;
    right: -1%;
    bottom: 1%;
  }

  .present {
    --width: clamp(6.5rem, 12vw, 13rem);
    --period: 16s;
    --delay: -7s;
    --turn: -16deg;
    --light: .7;
    right: 14%;
    bottom: -8%;
  }

  @keyframes drift {
    from { transform: translate3d(-6px, -10px, 0) rotate(calc(var(--turn) - 5deg)); }
    to { transform: translate3d(12px, 14px, 0) rotate(calc(var(--turn) + 6deg)); }
  }

  @media (max-width: 720px) {
    .branch { top: 5%; left: -28%; }
    .bauble { top: 9%; right: -15%; }
    .silver { left: -15%; bottom: -3%; }
    .candy { right: -9%; bottom: 4%; }
    .present { right: 12%; bottom: -7%; }
  }

  @media (max-height: 580px) {
    .bauble { top: 1%; }
    .silver { bottom: -19%; }
  }

  @media (prefers-reduced-motion: reduce) {
    .prop img { animation: none; transform: rotate(var(--turn)); }
  }
</style>
