<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Participant } from '../shared/lobby.js';
  import Icon from './Icon.svelte';

  let { person, self = false, actions }: {
    person: Participant; self?: boolean; actions?: Snippet;
  } = $props();
</script>

<li class="person" class:self aria-current={self ? 'true' : undefined}>
  <div class="photo-frame paper-texture">
    <img src={person.photo} alt="" decoding="async" />
    <span class="ready-marker" class:ready={person.ready} title={person.ready ? 'Готов' : 'Ожидает'}>
      <Icon name={person.ready ? 'check' : 'circle'} size={15} />
      <span class="sr-only">{person.ready ? 'Готов' : 'Ожидает'}</span>
    </span>
  </div>
  <span class="person-name">{person.name}{self ? ' (вы)' : ''}</span>
  {#if actions}
    <div class="person-actions">{@render actions()}</div>
  {/if}
</li>

<style>
  .person {
    min-width: 0;
    text-align: center;
  }

  .photo-frame {
    isolation: isolate;
    position: relative;
    background: var(--paper);
    padding: .36rem .36rem .8rem;
    border-radius: 2px 3px 1px 3px;
    transform: rotate(-2deg);
    margin: 0 .11rem .52rem;
    transition: transform 180ms ease-out, background-color 180ms ease-out;
  }

  .person:nth-child(3n + 2) .photo-frame { transform: rotate(1.7deg); }
  .person:nth-child(3n) .photo-frame { transform: rotate(-.6deg); }
  .person:hover .photo-frame { transform: rotate(0); }
  .self .photo-frame { background: var(--accent); outline: 1px solid var(--accent); }

  img {
    width: 100%;
    aspect-ratio: 1;
    display: block;
    object-fit: cover;
    background: #232329;
  }

  .ready-marker {
    display: grid;
    place-items: center;
    position: absolute;
    right: -.44rem;
    top: -.35rem;
    border-radius: 50%;
    width: 1.65rem;
    height: 1.65rem;
    background: var(--surface);
    color: var(--text);
    border: 2px solid var(--bg);
    z-index: 1;
    transition: background-color 160ms ease, color 160ms ease;
  }

  .ready-marker.ready { background: var(--accent); color: var(--bg); }

  .person-name {
    display: block;
    font-weight: 750;
    font-size: .9rem;
    color: var(--text);
    overflow-wrap: anywhere;
  }

  .person-actions {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: .15rem;
    margin: .25rem -.18rem 0;
  }
</style>
