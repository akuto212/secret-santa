<script lang="ts">
  import { onMount, tick as afterRender } from 'svelte';
  import type { DrawTiming, Lobby, Participant, Recipient, Session } from '../shared/lobby.js';
  import DrawStage from './DrawStage.svelte';
  import HolidayBackdrop from './HolidayBackdrop.svelte';
  import Icon from './Icon.svelte';
  import ParticipantEditor from './ParticipantEditor.svelte';
  import Polaroid from './Polaroid.svelte';

  type LinkKind = 'organizer' | 'participant' | 'invite';
  type Mode = LinkKind | 'home' | 'loading' | 'invalid';

  class ApiError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }

  let mode = $state<Mode>('loading');
  let token = '';
  let inviteToken = '';
  let session = $state<Session>();
  let lobby = $state<Lobby>();
  let recipient = $state<Recipient>();
  let secretUrl = $state('');
  let creating = $state(false);
  let editing = $state<string>();
  let removing = $state<Participant>();
  let copyStatus = $state('');
  let copyTimer: number | undefined;
  let fallbackLink = $state<{ label: string; url: string }>();
  let linkInput = $state<HTMLInputElement>();
  let error = $state('');
  let busy = $state(false);
  let reconnecting = $state(false);
  let now = $state(0);
  let offset = 0;
  let version = 0;
  let events: EventSource | undefined;
  let fetchingResult = false;
  let nextResultAttempt = 0;

  const member = $derived.by(() => {
    const viewer = session;
    return viewer?.role === 'participant'
      ? lobby?.participants.find(({ id }) => id === viewer.participantId)
      : undefined;
  });
  const canDraw = $derived(Boolean(lobby && lobby.participants.length >= 2
    && lobby.participants.every(({ ready }) => ready)));
  const readyCount = $derived(lobby?.participants.filter(({ ready }) => ready).length ?? 0);
  const total = $derived(lobby?.participants.length ?? 0);
  const showingDraw = $derived(Boolean(lobby?.draw && mode === 'participant' && now >= lobby.draw.startsAt));
  const editedPerson = $derived(lobby?.participants.find(({ id }) => id === editing));
  const year = new Date().getFullYear();

  function link(kind: LinkKind, key: string) {
    return new URL(`#${kind}=${key}`, window.location.href).href;
  }

  async function api<T>(path: string, key = '', payload?: unknown, method = payload === undefined ? 'GET' : 'POST'): Promise<T> {
    const headers = new Headers();
    if (key) headers.set('Authorization', `Bearer ${key}`);
    if (payload !== undefined) headers.set('Content-Type', 'application/json');
    let response: Response;
    try {
      response = await fetch(`/api/${path}`, {
        headers,
        method,
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });
    } catch {
      throw new Error('Сервер недоступен. Попробуйте ещё раз.');
    }
    if (!response.ok) {
      const body = await response.json().catch(() => undefined);
      throw new ApiError(response.status, body?.error ?? 'Ошибка сервера.');
    }
    return response.status === 204 ? undefined as T : response.json();
  }

  function message(cause: unknown) {
    return cause instanceof Error ? cause.message : 'Не удалось выполнить запрос.';
  }

  function recoverToken(invite: string) {
    try {
      return localStorage.getItem(`santa.invite.${invite}`);
    } catch {
      return null;
    }
  }

  function saveToken(invite: string, key: string) {
    try {
      localStorage.setItem(`santa.invite.${invite}`, key);
    } catch {
      // The personal URL also works when browser storage is disabled.
    }
  }

  async function loadSession(role: 'organizer' | 'participant', key: string, replaceUrl = false) {
    const currentVersion = version;
    const started = Date.now();
    const data = await api<Session>('session', key);
    if (currentVersion !== version) return;
    if (data.role !== role) throw new ApiError(404, 'Ссылка недействительна.');

    offset = data.serverTime - (started + Date.now()) / 2;
    now = Date.now() + offset;
    mode = role;
    token = key;
    lobby = data.lobby;
    session = data;
    if (role === 'organizer' && !data.lobby.participants.length && !data.lobby.draw) editing = 'new';
    secretUrl = link(role, key);
    if (replaceUrl) history.replaceState(null, '', secretUrl);

    events?.close();
    const stream = new EventSource(`/api/live/${data.lobby.id}/events`);
    events = stream;
    stream.onmessage = ({ data }) => {
      if (events !== stream) return;
      const state = JSON.parse(data) as Lobby;
      const viewer = session;
      if (viewer?.role === 'participant' && !state.participants.some(({ id }) => id === viewer.participantId)) {
        openRemovedLink();
        return;
      }
      lobby = state;
      reconnecting = false;
      tick();
    };
    stream.onerror = () => {
      if (events === stream) reconnecting = true;
    };
    tick();
  }

  function openRemovedLink() {
    version++;
    events?.close();
    events = undefined;
    token = '';
    session = undefined;
    lobby = undefined;
    mode = 'invalid';
    error = 'Организатор удалил вас из лобби.';
  }

  async function openLink() {
    const currentVersion = ++version;
    events?.close();
    events = undefined;
    token = '';
    session = undefined;
    lobby = undefined;
    recipient = undefined;
    creating = false;
    editing = undefined;
    removing = undefined;
    window.clearTimeout(copyTimer);
    copyStatus = '';
    fallbackLink = undefined;
    error = '';
    busy = false;
    reconnecting = false;
    fetchingResult = false;
    nextResultAttempt = 0;
    mode = 'loading';

    const fragment = window.location.hash;
    if (!fragment) {
      mode = 'home';
      return;
    }
    const match = fragment.match(/^#(organizer|participant|invite)=([0-9a-f]{64})$/);
    if (!match) {
      mode = 'invalid';
      error = 'Ссылка недействительна.';
      return;
    }

    const [, role, key] = match;
    try {
      if (role === 'invite') {
        inviteToken = key;
        const saved = recoverToken(key);
        if (saved) {
          try {
            await loadSession('participant', saved, true);
            return;
          } catch (cause) {
            if (!(cause instanceof ApiError && cause.status === 404)) throw cause;
          }
        }
        if (currentVersion === version) mode = 'invite';
      } else {
        await loadSession(role as 'organizer' | 'participant', key);
      }
    } catch (cause) {
      if (currentVersion !== version) return;
      mode = 'invalid';
      error = message(cause);
    }
  }

  async function action(run: (current: () => boolean) => Promise<void>) {
    if (busy) return;
    const currentVersion = version;
    const current = () => version === currentVersion;
    busy = true;
    error = '';
    try {
      await run(current);
    } catch (cause) {
      if (current()) {
        error = message(cause);
        await afterRender();
        if (current()) document.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
      }
    } finally {
      if (current()) busy = false;
    }
  }

  async function createLobby(event: SubmitEvent) {
    event.preventDefault();
    const title = new FormData(event.currentTarget as HTMLFormElement).get('title');
    await action(async (current) => {
      const created = await api<{ token: string }>('lobbies', '', { title });
      if (!current()) return;
      history.replaceState(null, '', link('organizer', created.token));
      await openLink();
    });
  }

  async function openCreation() {
    error = '';
    creating = true;
    await afterRender();
    document.getElementById('lobby-title')?.focus();
  }

  async function beginEditing(id: string) {
    editing = id;
    error = '';
    removing = undefined;
    await afterRender();
    document.getElementById('participant-name')?.focus();
  }

  async function acceptInvite() {
    const invite = inviteToken;
    const key = recoverToken(invite)
      ?? Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    saveToken(invite, key);
    await action(async (current) => {
      try {
        await api('invites/accept', '', { invite, token: key });
      } catch (cause) {
        // A request can succeed even if its response is lost.
        if (!current()) return;
        try {
          await loadSession('participant', key, true);
          return;
        } catch {
          throw cause;
        }
      }
      saveToken(invite, key);
      if (!current()) return;
      history.replaceState(null, '', link('participant', key));
      await openLink();
    });
  }

  function encodePhoto(file: File) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(new Error('Не удалось прочитать фотографию.'));
      reader.readAsDataURL(file);
    });
  }

  async function saveParticipant(event: SubmitEvent, participantId?: string) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const file = data.get('photo');
    await action(async (current) => {
      const hasPhoto = file instanceof File && Boolean(file.size);
      if ((!hasPhoto && !participantId) || (file instanceof File && file.size > 5 * 1024 * 1024)) {
        throw new Error('Выберите фотографию размером до 5 МБ.');
      }
      const photo = hasPhoto ? await encodePhoto(file) : undefined;
      if (!current()) return;
      await api(participantId ? `participants/${participantId}` : 'participants', token, {
        name: data.get('name'), photo,
      }, participantId ? 'PATCH' : 'POST');
      if (!current()) return;
      editing = undefined;
    });
  }

  function removeParticipant(person: Participant) {
    return action(async (current) => {
      await api(`participants/${person.id}`, token, undefined, 'DELETE');
      if (!current()) return;
      if (editing === person.id) editing = undefined;
      removing = undefined;
    });
  }

  async function copyLink(label: string, url: string | Promise<string>) {
    const currentVersion = version;
    window.clearTimeout(copyTimer);
    copyStatus = '';
    fallbackLink = undefined;
    try {
      if (typeof url !== 'string' && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const content = url.then((href) => new Blob([href], { type: 'text/plain' }));
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': content })]);
      } else {
        await navigator.clipboard.writeText(await url);
      }
      if (currentVersion === version) {
        copyStatus = 'Ссылка скопирована';
        copyTimer = window.setTimeout(() => { copyStatus = ''; }, 2500);
      }
    } catch {
      const href = await url;
      if (currentVersion !== version) return;
      fallbackLink = { label, url: href };
      await afterRender();
      linkInput?.focus();
      linkInput?.select();
    }
  }

  function copyInvite(person: Participant) {
    return action(() => copyLink(`Приглашение для ${person.name}`,
      api<{ invite: string }>(`participants/${person.id}/invite`, token)
        .then(({ invite }) => link('invite', invite))));
  }

  function setReady(ready: boolean) {
    return action(async () => {
      await api('ready', token, { ready });
    });
  }

  function draw() {
    return action(async (current) => {
      const timing = await api<DrawTiming>('draw', token, {});
      if (!current()) return;
      if (lobby) lobby = { ...lobby, draw: timing };
      tick();
    });
  }

  function tick() {
    if (!lobby?.draw) return;
    now = Date.now() + offset;
    if (mode === 'participant' && now >= lobby.draw.revealAt
      && !recipient && !fetchingResult && now >= nextResultAttempt) {
      void loadResult();
    }
  }

  async function loadResult() {
    const currentVersion = version;
    fetchingResult = true;
    try {
      const result = await api<Recipient>('result', token);
      if (currentVersion === version) recipient = result;
    } catch (cause) {
      if (currentVersion === version) {
        nextResultAttempt = now + (cause instanceof ApiError && cause.status === 409 ? 250 : 2000);
      }
    } finally {
      if (currentVersion === version) fetchingResult = false;
    }
  }

  onMount(() => {
    void openLink();
    window.addEventListener('hashchange', openLink);
    const timer = window.setInterval(tick, 60);
    return () => {
      events?.close();
      window.removeEventListener('hashchange', openLink);
      window.clearInterval(timer);
      window.clearTimeout(copyTimer);
    };
  });
</script>

<svelte:head>
  {#if mode === 'participant'}
    <link rel="preload" as="image" href="/art/hat-upright.webp" media="(prefers-reduced-motion: no-preference)" />
    <link rel="preload" as="image" href="/art/hat-open.webp" media="(prefers-reduced-motion: no-preference)" />
  {/if}
</svelte:head>

<HolidayBackdrop home={mode === 'home' && !creating} />

<div class="interface" class:fading={showingDraw} inert={showingDraw}>
  {#if mode === 'organizer' || mode === 'participant'}
    {@const label = mode === 'organizer' ? 'Ссылка организатора' : 'Личная ссылка'}
    <header class="site-header">
      <button class="button secondary compact share-button" type="button"
        onclick={() => copyLink(label, secretUrl)} aria-label={'Копировать: ' + label.toLowerCase()}>
        <Icon name="link" size={17} />
        <span>{label}</span>
      </button>
    </header>
  {/if}

  {#if lobby}
    {#if error || reconnecting || copyStatus || fallbackLink}
      <div class="notice-row">
        {#if error}<p role="alert" class="error">{error}</p>{/if}
        {#if reconnecting}<p role="status" class="muted">Переподключение к лобби…</p>{/if}
        {#if copyStatus}<p role="status" class="copy-status"><Icon name="check" size={16} /> {copyStatus}</p>{/if}
        {#if fallbackLink}
          <label class="field link-fallback">
            <span>{fallbackLink.label}</span>
            <input bind:this={linkInput} value={fallbackLink.url} readonly onclick={(event) => event.currentTarget.select()} />
          </label>
        {/if}
      </div>
    {/if}

    {#if mode === 'organizer'}
      <main class="lobby-layout organizer">
        <section class="lobby-controls">
          <h1 class="lobby-title"><span class="paper-label paper-texture">{lobby.title}</span></h1>
          <div class="lobby-person-count"><Icon name="users" size={19} /> {total} в лобби</div>
          {#if lobby.draw}
            <p class="draw-status" role="status">
              {#if now < lobby.draw.startsAt}
                <Icon name="play" size={18} /> Жеребьёвка начинается…
              {:else if now < lobby.draw.countdownEndsAt}
                <Icon name="play" size={18} /> До жеребьёвки {Math.ceil((lobby.draw.countdownEndsAt - now) / 1000)}
              {:else if now < lobby.draw.revealAt}
                <Icon name="play" size={18} /> Жеребьёвка идёт…
              {:else}
                <Icon name="check" size={19} /> Жеребьёвка завершена
              {/if}
            </p>
          {:else}
            <button type="button" class="button primary launch-button" disabled={busy || !canDraw} onclick={draw}>
              <Icon name="play" size={22} /> Запустить жеребьёвку
            </button>
            {#if !canDraw}
              <p class="muted draw-hint">{total < 2 ? 'Добавьте хотя бы двух участников' : 'Дождитесь готовности всех участников'}</p>
            {/if}
          {/if}
        </section>

        <section class="roster" aria-labelledby="roster-title">
          <div class="roster-heading">
            <h2 id="roster-title">Участники</h2>
            <span aria-label={'Готовы ' + readyCount + ' из ' + total}>{readyCount} / {total}</span>
          </div>
          <progress aria-label="Готовность участников" max={Math.max(total, 1)} value={readyCount}></progress>
          <ul class="people organizer-people">
            {#each lobby.participants as person (person.id)}
              <Polaroid {person}>
                {#snippet actions()}
                  {#if !lobby?.draw}
                    {#if !person.joined}
                      <button type="button" class="icon-button" disabled={busy} onclick={() => copyInvite(person)}
                        title={'Копировать приглашение для ' + person.name} aria-label={'Копировать приглашение для ' + person.name}>
                        <Icon name="copy" size={17} />
                      </button>
                    {/if}
                    <button type="button" class="icon-button" disabled={busy} onclick={() => beginEditing(person.id)}
                      title={'Редактировать: ' + person.name} aria-label={'Редактировать: ' + person.name}><Icon name="pencil" size={16} /></button>
                    <button type="button" class="icon-button danger-icon" disabled={busy} onclick={() => { removing = person; }}
                      title={'Удалить: ' + person.name} aria-label={'Удалить: ' + person.name}><Icon name="trash" size={17} /></button>
                  {/if}
                {/snippet}
              </Polaroid>
            {/each}
            {#if !lobby.draw}
              <li class="add-item">
                <button class="add-person" type="button" disabled={busy} onclick={() => beginEditing('new')}
                  aria-label="Открыть форму добавления участника"><span><Icon name="plus" size={27} /></span>Добавить</button>
              </li>
            {/if}
          </ul>

          {#if !lobby.draw && removing}
            {@const person = removing}
            <div class="remove-prompt" role="group" aria-label="Подтверждение удаления">
              <p>Удалить «{person.name}» из лобби?</p>
              <button class="button danger compact" type="button" disabled={busy} onclick={() => removeParticipant(person)}>Удалить</button>
              <button class="button secondary compact" type="button" disabled={busy} onclick={() => { removing = undefined; }}>Отмена</button>
            </div>
          {/if}
          {#if !lobby.draw && (editing === 'new' || editedPerson)}
            {#key editing}
              <ParticipantEditor person={editedPerson} {busy} onSave={saveParticipant} onClose={() => { editing = undefined; }} />
            {/key}
          {/if}
        </section>
      </main>
    {:else if mode === 'participant' && member}
      <main class="guest-layout">
        <div class="guest-heading">
          <h1>Привет, <span class="rough-name paper-texture">{member.name}!</span></h1>
          <p class="muted">{lobby.title}</p>
        </div>
        <ul class="people guest-people" aria-label="Участники">
          {#each lobby.participants as person (person.id)}
            <Polaroid {person} self={person.id === member.id} />
          {/each}
        </ul>
        <div class="guest-controls">
          {#if lobby.draw}
            <p class="draw-status" role="status">Жеребьёвка начинается…</p>
          {:else}
            <button type="button" class="button ready-button" class:primary={!member.ready} class:secondary={member.ready}
              aria-pressed={member.ready} disabled={busy} onclick={() => setReady(!member?.ready)}>
              <Icon name={member.ready ? 'x' : 'check'} size={23} /> {member.ready ? 'Отменить готовность' : 'Я готов'}
            </button>
          {/if}
          <p class="muted ready-caption">Готовы <strong>{readyCount} из {total}</strong></p>
        </div>
      </main>
    {/if}
  {:else}
    <main class="entry" class:landing={mode === 'home' && !creating}>
      {#if mode === 'home' && !creating}
        <div class="hero">
          <div class="hero-art">
            <h1 class="hero-title"><span>Тайный</span><span>Санта</span></h1>
            <span class="hand-year">{year}
              <svg aria-hidden="true" viewBox="0 0 174 76" preserveAspectRatio="none">
                <path d="M149 11C128-4 58 2 19 24-9 40 1 61 39 68c42 7 110-5 128-25 16-18-11-34-49-33M35 69c34 7 82 0 111-13" />
              </svg>
            </span>
            <svg class="hero-star" aria-hidden="true" viewBox="0 0 48 53"><path d="M24 2c1 16-3 31-4 48M7 29c13-5 24-9 37-8M15 12c4 11 13 20 24 26" /></svg>
          </div>
          <button type="button" class="button primary hero-button" onclick={openCreation}><Icon name="plus" size={23} /> Создать лобби</button>
        </div>
      {:else if mode === 'home'}
        <section class="entry-panel">
          <button class="text-button back-button" type="button" onclick={() => { creating = false; error = ''; }}>
            <Icon name="arrow-left" size={18} /> Назад
          </button>
          <h1>Создать лобби</h1>
          {#if error}<p role="alert" class="error">{error}</p>{/if}
          <form class="create-form" onsubmit={createLobby}>
            <label class="field" for="lobby-title">
              <span>Название лобби</span>
              <input id="lobby-title" name="title" maxlength="80" autocomplete="off" required />
            </label>
            <button class="button primary" disabled={busy}><Icon name="plus" size={21} /> Создать лобби</button>
          </form>
        </section>
      {:else if mode === 'invite'}
        <section class="entry-panel">
          <Icon name="gift" size={34} />
          <h1>Приглашение</h1>
          <p class="muted">Прими приглашение, чтобы войти в лобби.</p>
          {#if error}<p role="alert" class="error">{error}</p>{/if}
          <button type="button" class="button primary" disabled={busy} onclick={acceptInvite}>
            <Icon name="check" size={20} /> Принять приглашение
          </button>
        </section>
      {:else if mode === 'invalid'}
        <section class="entry-panel">
          <h1>Нет доступа</h1>
          {#if error}<p role="alert" class="error">{error}</p>{/if}
        </section>
      {:else}
        <p class="muted" role="status">Загрузка…</p>
      {/if}
    </main>
  {/if}
</div>

{#if showingDraw && lobby?.draw}
  <DrawStage timing={lobby.draw} {now} {recipient} />
{/if}
