<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Participant } from '../shared/lobby.js';
  import Icon from './Icon.svelte';

  let { person, busy, onSave, onClose }: {
    person?: Participant;
    busy: boolean;
    onSave: (event: SubmitEvent, id?: string) => void;
    onClose: () => void;
  } = $props();

  let preview = $state('');

  function choosePhoto(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (preview) URL.revokeObjectURL(preview);
    preview = file ? URL.createObjectURL(file) : '';
  }

  onDestroy(() => {
    if (preview) URL.revokeObjectURL(preview);
  });
</script>

<form class="editor" onsubmit={(event) => onSave(event, person?.id)}>
  <h2>{person ? 'Редактировать участника' : 'Новый участник'}</h2>
  <div class="editor-fields">
    <div class="editor-picture paper-texture">
      {#if preview || person}
        <img src={preview || person?.photo} alt="" />
      {:else}
        <Icon name="image-plus" size={27} />
      {/if}
    </div>
    <div class="editor-inputs">
      <label class="field">
        <span>Имя</span>
        <input id="participant-name" name="name" value={person?.name ?? ''} maxlength="80" autocomplete="off" required />
      </label>
      <label class="field">
        <span>Фотография</span>
        <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required={!person} onchange={choosePhoto} />
      </label>
    </div>
  </div>
  <div class="editor-actions">
    <button class="button primary compact" disabled={busy}>
      <Icon name={person ? 'check' : 'plus'} size={18} />
      {person ? 'Сохранить' : 'Добавить участника'}
    </button>
    <button class="button secondary compact" type="button" disabled={busy} onclick={onClose}>Отмена</button>
  </div>
</form>

<style>
  .editor {
    display: grid;
    gap: 1rem;
    border-block-start: 1px solid var(--line);
    margin-block-start: 1.5rem;
    padding-block-start: 1rem;
  }

  h2 { font-size: 1.05rem; margin: 0; }

  .editor-fields {
    display: grid;
    grid-template-columns: minmax(3.55rem, 5rem) minmax(0, 1fr);
    align-items: start;
    gap: 1rem;
  }

  .editor-picture {
    isolation: isolate;
    display: grid;
    place-items: center;
    background: var(--paper);
    color: #4b493f;
    padding: .3rem .3rem .62rem;
    aspect-ratio: .94;
    transform: rotate(-4deg);
    margin-top: .55rem;
    border-radius: 2px 3px 1px 2px;
  }

  img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
  .editor-inputs { display: grid; gap: .75rem; min-width: 0; }
  .editor-actions { display: flex; flex-wrap: wrap; gap: .55rem; }
</style>
