<!-- 邮局档位、分段存档与护眼安全点。by AI.Coding -->
<script lang="ts">
  import { onWindowInactive } from '../../desktop';
  import ShellCoin from '../components/ShellCoin.svelte';
  import Keyboard from '../components/Keyboard.svelte';
  import Hands, { HAND_OPACITY } from '../components/Hands.svelte';
  import { fingerFor, keyFor } from '../../engine/fingers';
  import PageHeader from '../components/PageHeader.svelte';
  import { onMount, tick } from 'svelte';
  import { freshBottle, makeBottle, replySounds, type BottleEdition } from '../../content/bottle';
  import {
    newMail,
    openMailCover,
    readingPages,
    MAIL_TIERS,
    mailHasReply,
    mailTier,
    PART_NAMES,
    PARTS,
    partSpeed,
    pinyinForSelection,
    mailAccuracyLabel,
    totals,
    resetMailSegment,
    type MailDraft,
    type MailDraftVersion,
    type Part,
    typeMail,
  } from '../../engine/postcard';
  import { canOpenRestart } from '../../engine/restart';
  import { ActiveSample } from '../../engine/rest';
  import { coinsForRun } from '../../engine/combo';
  import { app, isMac } from '../state.svelte';
  import { MailDraftConflict } from '../../store/repo';
  import Stars from '../components/Stars.svelte';
  import SyncChip from '../components/SyncChip.svelte';
  import RestartDialog from '../components/RestartDialog.svelte';
  import harbor from '../art/bottle-harbor.webp';

  let { from: backTo }: { from?: 'harbor' } = $props();
  let draft = $state<MailDraft>();
  let earned = $state(0);
  let focused = $state(false);
  const active = new ActiveSample();
  const available = $derived(MAIL_TIERS.filter((tier) => app.activityContext.cleared(tier.lesson)));
  let bottle = $derived(draft ? makeBottle(draft.seed, draft.edition ?? 1) : undefined);
  const hasReply = $derived(mailHasReply(bottle?.edition));
  const displayParts = $derived(hasReply ? PARTS : PARTS.filter((part) => part !== 'reply'));
  let part = $derived(
    draft && PARTS.includes(draft.step as Part) ? (draft.step as Part) : undefined,
  );
  let target = $derived(
    !draft || !bottle
      ? ''
      : part === 'english'
        ? bottle.english
        : part === 'pinyin'
          ? bottle.pinyin
          : bottle.replies[draft.choice],
  );
  let cursor = $derived(part && draft ? draft.parts[part].chars : 0);
  const spelling = $derived(part === 'pinyin' && mailTier(bottle?.edition) >= 2);
  const syllables = $derived(spelling ? target.split(' ') : []);
  const syllableIndex = $derived(spelling ? target.slice(0, cursor).split(' ').length - 1 : 0);
  const characters = $derived(spelling ? (bottle?.pinyinHint.match(/\p{Script=Han}/gu) ?? []) : []);
  const displayText = $derived(spelling ? characters.join('') : target);
  const displayCursor = $derived(spelling ? syllableIndex : cursor);
  const pages = $derived(readingPages(displayText, part === 'english' ? 90 : spelling ? 24 : 42));
  const pageIndex = $derived(pages.filter((start) => start <= displayCursor).length - 1);
  const from = $derived(pages[pageIndex] ?? 0);
  const until = $derived(pages[pageIndex + 1] ?? displayText.length);
  const targetFrom = $derived(
    !spelling ? from : from === 0 ? 0 : syllables.slice(0, from).join(' ').length + 1,
  );
  let hintedSyllable = $state(-1);
  let showSound = $state(false);
  let hint = $state(''),
    error = $state(''),
    busy = $state(false);
  let segmentRestartOpen = $state(false);
  let segmentRestartError = $state('');
  let box = $state<HTMLInputElement>();
  let handGuide = $state<ReturnType<typeof Hands>>();
  let composing = $state(false);
  let last = 0;
  const repo = app.repo!;
  const profileId = app.profile!.id;
  const key = `postcard:${profileId}` as const;
  const tabKey = `postoffice.pending.${app.family!.id}.${profileId}`;
  const writer = crypto.randomUUID();
  let confirmed: MailDraft | undefined;
  let conflicts = $state.raw<MailDraft[]>([]);
  let writeEpoch = 0;
  let unflushed = false;
  let pendingWrite: Promise<void> = Promise.resolve();
  const keyHint = $derived(
    part === 'english' ||
      (part === 'pinyin' &&
        (!spelling || target[cursor] === ' ' || hintedSyllable === syllableIndex))
      ? keyFor(target[cursor] ?? '')
      : undefined,
  );
  function checkpoint() {
    if (!unflushed || !draft) return;
    try {
      const base = confirmed && {
        run: confirmed.run,
        revision: confirmed.revision,
        savedAt: confirmed.savedAt,
      };
      sessionStorage.setItem(tabKey, JSON.stringify({ draft, base }));
    } catch {
      /* IndexedDB remains primary. */
    }
  }
  function persist() {
    if (!draft) return Promise.resolve();
    const snapshot = $state.snapshot(draft);
    const epoch = writeEpoch;
    unflushed = true;
    const write = pendingWrite
      .catch(() => {})
      .then(async () => {
        if (epoch !== writeEpoch) throw new MailDraftConflict();
        const base = confirmed;
        const saved = await repo.saveMailDraft(key, snapshot, base, writer);
        if (!saved) {
          writeEpoch++;
          if (draft && draft.run.runId === snapshot.run.runId) {
            // 已进入队列的后续按键可能比触发冲突的那次更多，保留最后一份完整输入。
            const latest = $state.snapshot(draft);
            await repo.saveMailDraft(key, latest, base, writer);
          }
          unflushed = false;
          await reopenMail();
          throw new MailDraftConflict();
        }
        confirmed = saved;
      });
    pendingWrite = write;
    void write
      .then(() => {
        if (pendingWrite === write) unflushed = false;
      })
      .catch((cause) => {
        error =
          cause instanceof MailDraftConflict
            ? '邮袋已在另一个窗口更新。冲突时的输入留在下方。'
            : '邮袋暂时没存好，请重试保存。';
      });
    return write;
  }
  function focusTask() {
    void tick().then(() => {
      if (part && !draft?.gate && !app.rest) box?.focus({ preventScroll: true });
      else if (draft?.step === 'cover')
        document
          .querySelector<HTMLButtonElement>('.cover-story .primary')
          ?.focus({ preventScroll: true });
      else document.querySelector<HTMLElement>('.letter h2')?.focus({ preventScroll: true });
    });
  }

  /** 默认使用目前最高档，也可以在封面挑选其他已解锁的瓶。 */
  function another(edition: BottleEdition = available.at(-1)?.edition ?? 4) {
    const recent = draft?.recent ?? [];
    draft = newMail(freshBottle(recent, edition), app.newRun(), recent);
    hint = '';
    earned = 0;
    void persist();
    focusTask();
  }
  async function reopenMail() {
    const [current, savedConflicts] = await Promise.all([
      repo.loadMailDraft(key),
      repo.mailConflicts(profileId),
    ]);
    confirmed = current;
    draft = current;
    conflicts = savedConflicts;
    earned =
      current?.step === 'delivered'
        ? coinsForRun(
            await repo.listCoinRecords(current.run.profileId),
            current.run.profileId,
            current.run.runId,
          )
        : 0;
    focusTask();
  }
  async function load() {
    error = '';
    try {
      await reopenMail();
      // A hard reload can cancel outstanding IndexedDB transactions.
      let saved: MailDraft | undefined;
      let expected: MailDraftVersion | undefined;
      try {
        const serialized = JSON.parse(sessionStorage.getItem(tabKey) ?? 'null') as
          MailDraft | { draft: MailDraft; base?: MailDraftVersion } | null;
        if (serialized && 'draft' in serialized) ({ draft: saved, base: expected } = serialized);
        else saved = serialized ?? undefined;
      } catch {
        /* No usable checkpoint. */
      }
      if (saved?.run.profileId === profileId && saved.step !== 'delivered') {
        const restored = await repo.saveMailDraft(key, saved, expected, writer);
        if (restored) draft = confirmed = restored;
        else {
          await reopenMail();
          error = '邮袋已在另一个窗口更新。冲突时的输入留在下方。';
        }
      }
      try {
        sessionStorage.removeItem(tabKey);
      } catch {
        /* Storage may be disabled. */
      }
      if (!draft) another();
      else focusTask();
    } catch {
      error = '暂时打不开邮袋，请再试一次。';
    }
  }
  onMount(() => {
    void load();
    const timer = setInterval(() => {
      app.activeTick(
        active.sample(
          performance.now(),
          !!part && focused && !draft?.gate && !app.rest && document.visibilityState === 'visible',
        ),
      );
    }, 200);
    const hide = () => {
      last = 0;
      active.sample(performance.now(), false);
      checkpoint();
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') hide();
    };
    window.addEventListener('pagehide', hide);
    const detachInactive = onWindowInactive(hide);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', hide);
      detachInactive();
      document.removeEventListener('visibilitychange', onVis);
    };
  });
  function step(to: MailDraft['step']) {
    if (!draft) return;
    if (draft.step === 'cover' && to === 'english') openMailCover(draft, Date.now());
    draft.step = to;
    draft.gate = false;
    showSound = false;
    hintedSyllable = -1;
    hint = '';
    last = 0;
    composing = false;
    persist();
    focusTask();
  }
  function accept(el: HTMLInputElement) {
    if (app.rest || draft?.gate || !draft || !part || composing || !el.value || el !== box) return;
    let input = el.value;
    el.value = '';
    const selectedChinese = spelling && /\p{Script=Han}/u.test(input);
    if (selectedChinese) {
      input = pinyinForSelection(input, characters, syllableIndex, target, cursor);
      if (!input) return;
    } else if (part !== 'reply' && /[^\x20-\x7e]/.test(input)) {
      hint = spelling ? '请输入拼音字母，或选出画线的汉字。' : '这里用英文键盘，切换后继续。';
      return;
    }
    if (part === 'reply') {
      if (/^[a-z ]+$/i.test(input)) {
        hint = '请切到中文输入法，选好字再上屏。';
        return;
      }
      const punctuation: Record<string, string> = {
        ',': '，',
        '.': '。',
        '!': '！',
        '?': '？',
        ':': '：',
      };
      input = input.replace(/[,.!?:]/g, (c) => punctuation[c]!);
    }
    const now = performance.now();
    const beforePage = pageIndex;
    const ok = typeMail(draft, part, target, input, last ? now - last : 0, Date.now());
    last = now;
    const next = target[draft.parts[part].chars];
    hint = ok
      ? ''
      : selectedChinese
        ? `请选「${characters[syllableIndex]}」，再继续。`
        : spelling && next !== ' '
          ? '再拼一次，也可以点「提示这个音节」。'
          : `再试一下，当前是「${next === ' ' ? '空格' : next}」。`;
    if (!next) step(part === 'english' ? 'pinyin' : part === 'pinyin' ? 'neighbors' : 'seal');
    else if ((bottle?.edition === 3 || bottle?.edition === 6) && pageIndex > beforePage) {
      // 盖章后保留页边界；退出和重新打开会停在这枚章。
      draft.gate = true;
      last = 0;
      void persist();
    } else void persist();
    if (
      ok &&
      (!next ||
        draft.gate ||
        next === ' ' ||
        target[draft.parts[part]?.chars - 1] === ' ' ||
        part === 'reply')
    ) {
      app.restAt(async () => {
        last = 0;
        try {
          await pendingWrite;
          return true;
        } catch {
          return false;
        }
      }, focusTask);
    }
  }
  function choose(i: number) {
    if (app.rest || !bottle || !draft) return;
    if (i === bottle.answer) return step(hasReply ? 'choose' : 'seal');
    const n = bottle.neighbors[i]!,
      answer = bottle.neighbors[bottle.answer]!;
    hint =
      n.place === answer.place && n.taste === answer.taste
        ? '地址和口味都对了，再看航海日志：它拿的是有效封签，还是作废的那一张？'
        : n.place === answer.place
          ? `${n.name}也住在${n.place}，可是它喜欢${n.taste}。再看看口味便签。`
          : `${n.name}也喜欢${n.taste}，可是它住在${n.place}。再看看地址。`;
  }
  async function deliver() {
    if (app.rest || !draft || draft.step !== 'seal' || busy) return;
    busy = true;
    error = '';
    try {
      if (unflushed) await persist();
      else await pendingWrite;
      if (confirmed?.step !== 'seal') throw new MailDraftConflict();
      earned = await app.deliverMail(confirmed);
      await reopenMail();
    } catch (cause) {
      if (cause instanceof MailDraftConflict) {
        await reopenMail().catch(() => {});
        error = '邮袋已在另一个窗口更新，请查看当前进度。';
      } else error = '成绩还没有存好，请再点一次投递。';
    } finally {
      busy = false;
    }
  }
  async function leave() {
    if (busy || app.rest || segmentRestartOpen) return;
    try {
      await pendingWrite;
    } catch {
      checkpoint();
      pendingWrite = Promise.resolve();
    }
    app.route = backTo === 'harbor' ? { name: 'harbor' } : { name: 'map' };
  }

  function openSegmentRestart() {
    if (
      !draft ||
      !part ||
      !canOpenRestart({
        rest: app.rest,
        phase: draft.step,
        busy,
        composing,
      }) ||
      segmentRestartOpen
    )
      return;
    segmentRestartError = '';
    segmentRestartOpen = true;
  }

  function cancelSegmentRestart() {
    segmentRestartOpen = false;
    segmentRestartError = '';
    focusTask();
  }

  async function confirmSegmentRestart() {
    if (!draft || !part) return;
    segmentRestartError = '';
    const prevDraft = draft;
    const prevHinted = hintedSyllable;
    const prevShowSound = showSound;
    const prevHint = hint;
    const prevLast = last;
    const nextDraft = resetMailSegment($state.snapshot(draft), part, targetFrom, target);
    draft = nextDraft;
    hintedSyllable = -1;
    showSound = false;
    hint = '';
    last = 0;
    try {
      await persist();
      try {
        sessionStorage.removeItem(tabKey);
      } catch {
        /* Storage may be disabled. */
      }
      unflushed = false;
      segmentRestartOpen = false;
      focusTask();
    } catch (cause) {
      if (cause instanceof MailDraftConflict) {
        segmentRestartOpen = false;
        return;
      }
      draft = prevDraft;
      hintedSyllable = prevHinted;
      showSound = prevShowSound;
      hint = prevHint;
      last = prevLast;
      error = '';
      segmentRestartError = '保存失败，请再试一次。';
    }
  }
  // 图集按两行排列，每行四枚岛民邮票。
  const portraitPositions: Record<string, string> = {
    '🦊': '0% 0%',
    '🐻': '33.3333% 0%',
    '🐰': '66.6667% 0%',
    '🦔': '100% 0%',
    '🦉': '0% 100%',
    '🦦': '33.3333% 100%',
    '🐧': '66.6667% 100%',
    '🐼': '100% 100%',
  };
  const steps = $derived(
    hasReply
      ? ['读地址', '破译便签', '找收件人', '写回信', '盖邮戳']
      : ['读地址', '破译便签', '找收件人', '盖邮戳'],
  );
  const stepIndex = {
    cover: 0,
    english: 0,
    pinyin: 1,
    neighbors: 2,
    choose: 3,
    reply: 3,
    seal: 4,
    delivered: 4,
  } satisfies Record<MailDraft['step'], number>;
  const index = $derived(
    !hasReply && draft?.step === 'seal' ? 3 : stepIndex[draft?.step ?? 'cover'],
  );
</script>

<svelte:window
  onkeydown={(event) => {
    if (
      segmentRestartOpen ||
      event.key !== 'Escape' ||
      event.isComposing ||
      composing ||
      event.repeat
    )
      return;
    void leave();
  }}
/>

<section class="screen on office" aria-label="漂流瓶邮局" inert={segmentRestartOpen || !!app.rest}>
  <PageHeader
    title="漂流瓶邮局"
    backLabel={backTo === 'harbor' ? '码头' : '地图'}
    onBack={leave}
    {busy}
  >
    <div class="office-header-actions">
      {#if part}
        <button
          type="button"
          class="cap btn small desktop-segment-restart"
          disabled={busy || !!app.rest || composing}
          onclick={openSegmentRestart}
        >
          重练这一段
        </button>
      {/if}
      <SyncChip />
    </div>
  </PageHeader>
  <main class="letter pagecol" class:cover={draft?.step === 'cover'}>
    {#if draft && bottle}
      {#if draft.step === 'cover'}
        <div class="cover-art">
          <img
            src={harbor}
            alt="海浪托起一只漂流瓶，小八举着信，远处的灯塔指向小岛。"
            fetchpriority="high"
          />
        </div>
        <div class="cover-story">
          <div class="postmark"><span aria-hidden="true">✉</span> 海岛特快专递</div>
          <h2 tabindex="-1">收件人的名字，<br /><em>被海水泡掉了！</em></h2>
          <p class="intro">
            {hasReply
              ? '读航海日志，拼出口信，再给岛民写回信。'
              : '打出地址和拼音，帮小八找到收件人。'}
          </p>
          <dl class="manifest">
            <div>
              <dt>英文字母</dt>
              <dd>{bottle.english.match(/[a-z]/gi)?.length}<small> 个</small></dd>
            </div>
            <div>
              <dt>拼音音节</dt>
              <dd>{bottle.pinyin.split(' ').length}<small> 个</small></dd>
            </div>
            {#if hasReply}<div>
                <dt>回信汉字</dt>
                <dd>
                  {Math.min(
                    ...bottle.replies.map((r) => r.match(/\p{Script=Han}/gu)!.length),
                  )}<small> 起 </small>
                </dd>
              </div>{/if}
          </dl>
          <div class="tier-buttons" role="group" aria-label="漂流瓶档位">
            {#each MAIL_TIERS as tier (tier.edition)}
              {@const open = available.includes(tier)}
              <button
                class="cap btn small"
                disabled={!open}
                aria-pressed={mailTier(bottle.edition) === mailTier(tier.edition)}
                onclick={() => another(tier.edition)}
              >
                {tier.label}{open ? '' : ` · ${tier.lesson}`}
              </button>
            {/each}
          </div>
          <button class="cap btn primary dispatch" onclick={() => step('english')}>
            拆开漂流瓶 →
          </button>
          <p class="save-note">
            {hasReply ? '每页盖章，回地图后也能接着练。' : '打到一半也可以下次继续。'}
          </p>
          <details class="rules">
            <summary>怎样获得星星？</summary>
            {mailTier(bottle.edition) === 1
              ? '送达得一星，首次正确率达 85% 得两星，达 95% 得三星。'
              : '送达得一星，正确率达 90% 得两星，总体达 98% 且每段达 95% 得三星。'}
          </details>
        </div>
      {:else}
        <ol class="route-strip" aria-label="投递进度">
          {#each steps as label, i (label)}
            {@const done = draft.step === 'delivered' || i < index}
            <li
              class:here={!done && i === index}
              class:past={done}
              aria-current={!done && i === index ? 'step' : undefined}
            >
              <span aria-hidden="true">{done ? '✓' : i + 1}</span>{label}
            </li>
          {/each}
        </ol>
        {#if part}
          {#key part}
            <div class="task-heading">
              <div>
                <h2 tabindex="-1">
                  {part === 'english'
                    ? '修复瓶里的英文地址'
                    : part === 'pinyin'
                      ? '破译点心师的便签'
                      : '给岛民写一封回信'}
                </h2>
                <p>
                  {part === 'english'
                    ? bottle.englishHint
                    : part === 'pinyin'
                      ? spelling
                        ? '用中文输入法选出画线的字，也可以直接打拼音，用空格分开音节。'
                        : bottle.pinyinHint
                      : '切到中文输入法选字上屏。半角逗号和句号也可以。'}
                </p>
              </div>
              <span class="page-count">第 {pageIndex + 1} / {pages.length} 页</span>
            </div>
            <div class="manuscript">
              <div
                class="copy"
                class:chinese={spelling || part === 'reply'}
                aria-label={displayText.slice(from, until)}
              >
                {#each displayText.slice(from, until) as ch, i (i + from)}<span
                    class:done={i + from < displayCursor}
                    class:current={i + from === displayCursor}
                    class:space={ch === ' '}
                  >
                    {ch}
                  </span>{/each}
              </div>
              <div class="entry">
                <label for="post-input">
                  {part === 'reply' ? '中文回信' : part === 'pinyin' ? '输入拼音' : '英文录入'}
                </label>
                <input
                  id="post-input"
                  bind:this={box}
                  disabled={!!draft.gate || !!app.rest}
                  placeholder={part === 'reply'
                    ? '在这里选字上屏…'
                    : part === 'pinyin'
                      ? spelling
                        ? '选出画线的字，或输入拼音…'
                        : '拼出当前音节…'
                      : '照着上方文字敲键…'}
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                  onfocus={() => {
                    focused = true;
                    last = performance.now();
                  }}
                  onkeydown={(e) => {
                    if (!e.repeat && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey)
                      handGuide?.press(e.code);
                  }}
                  onkeyup={(e) => handGuide?.release(e.code)}
                  onblur={() => {
                    focused = false;
                    handGuide?.releaseAll();
                    last = 0;
                  }}
                  oncompositionstart={() => {
                    composing = true;
                  }}
                  oncompositionend={(e) => {
                    composing = false;
                    const el = e.currentTarget;
                    queueMicrotask(() => accept(el));
                  }}
                  oninput={(e) => {
                    if (!(e instanceof InputEvent && e.isComposing)) accept(e.currentTarget);
                  }}
                  onpaste={(e) => {
                    e.preventDefault();
                    hint = '试着自己打出来，邮戳会记下你的练习。';
                  }}
                />
              </div>
              <div class="mail-meter">
                <progress max={target.length} value={cursor} aria-label="本段输入进度"
                ></progress><small>{cursor} / {target.length} 字符</small>
              </div>
              <div class="segment-actions">
                <button
                  type="button"
                  class="cap btn small mobile-segment-restart"
                  disabled={busy || !!app.rest || composing}
                  onclick={openSegmentRestart}
                >
                  重练这一段
                </button>
              </div>
              {#if spelling}
                <div class="spelling-line">
                  <b>{syllableIndex + 1} / {characters.length}</b> · {target[cursor] === ' '
                    ? '这个音节完成了，按空格'
                    : target.slice(0, cursor).split(' ').at(-1) || '请输入拼音'}<button
                    class="cap btn small"
                    onclick={() => {
                      hintedSyllable = syllableIndex;
                      box?.focus();
                    }}
                  >
                    提示这个音节
                  </button>
                  {#if hintedSyllable === syllableIndex}<strong class="sound-tip">
                      {syllables[syllableIndex]}
                    </strong>{/if}
                </div>
              {:else if part === 'reply'}
                <div class="spelling-line">
                  <button
                    class="cap btn small"
                    aria-pressed={showSound}
                    onclick={() => {
                      showSound = !showSound;
                      box?.focus();
                    }}
                  >
                    {showSound ? '收起拼音' : '看拼音'}
                  </button>
                  {#if showSound}<span class="sound-tip">
                      {target[cursor]} · {replySounds[target[cursor] ?? ''] ?? '标点符号'}
                    </span>{/if}
                </div>
              {/if}

              {#if draft.gate}
                <button
                  class="cap btn primary"
                  onclick={() => {
                    if (!draft || app.rest) return;
                    draft.gate = false;
                    void persist();
                    focusTask();
                  }}
                >
                  盖章，继续下一页
                </button>
              {/if}
              <div class="hint" role="status">{hint}</div>
            </div>
            {#if part !== 'reply'}
              <div class="key-guide kb-wrap" aria-hidden="true">
                <Keyboard
                  platform={isMac ? 'mac' : 'win'}
                  target={keyHint?.code}
                  shift={keyHint?.shift}
                >
                  {#snippet hands()}
                    <Hands
                      bind:this={handGuide}
                      finger={keyHint ? fingerFor(keyHint.code) : undefined}
                      targets={keyHint
                        ? [keyHint.code, ...(keyHint.shift ? [keyHint.shift] : [])]
                        : []}
                      opacity={app.profile?.settings.handOpacity ?? HAND_OPACITY}
                    />
                  {/snippet}
                </Keyboard>
              </div>
            {/if}
          {/key}
        {:else if draft.step === 'neighbors'}
          <div class="task-heading">
            <div>
              <h2 tabindex="-1">谁在等这封信？</h2>
              <p>
                {bottle.seal
                  ? '对照地址、口味和有效封签，把信交给线索都吻合的岛民。'
                  : '对照地址和口味，找出等信的岛民。'}
              </p>
            </div>
          </div>
          <div class="sorting">
            <section class="clues">
              <h3>瓶里的线索</h3>
              <dl>
                <dt>地址</dt>
                <dd>{bottle.englishHint}</dd>
                <dt>口味</dt>
                <dd>{bottle.pinyinHint}</dd>
              </dl>
              {#if bottle.seal}<details>
                  <summary>重读航海日志</summary>
                  <p>{bottle.english}</p>
                </details>{/if}
            </section>
            <div class="selection">
              <div class="neighbors">
                {#each bottle.neighbors as n, i (n.name)}
                  <button
                    class="neighbor"
                    onclick={() => choose(i)}
                    aria-label={`选${n.name}，${n.place}，${n.taste}${n.seal ? '，封签 ' + n.seal : ''}`}
                  >
                    <span
                      class="portrait"
                      aria-hidden="true"
                      style:background-position={portraitPositions[n.icon]}
                    >
                      {#if !portraitPositions[n.icon]}{n.icon}{/if}
                    </span>
                    <span class="recipient">
                      <strong>{n.name}</strong><small>
                        <span>{n.place}</span><span class="separator">&#32;·&#32;</span><span>
                          {n.taste}
                        </span>{#if n.seal}<span class="separator">&#32;·&#32;</span><b>
                            {n.seal}
                          </b>{/if}
                      </small>
                    </span>
                    <span class="pick-arrow" aria-hidden="true">↗</span>
                  </button>
                {/each}
              </div>
              <div class="hint" role="status">{hint}</div>
            </div>
          </div>
        {:else}
          <div class="dispatch-sheet">
            {#if draft.step === 'delivered'}
              {@const t = totals(draft)}
              <h2 tabindex="-1">{bottle.neighbors[bottle.answer]!.name}收到信啦！</h2>
              <p>
                {bottle.arrival}
                {hasReply
                  ? draft.choice === 0
                    ? '它把你的祝福工整地贴进了生日手账。'
                    : '读到你的留言，它笑着给小八也念了一遍。'
                  : ''}
              </p>
              <Stars n={t.stars} size={56} />
              {#if earned}<p><ShellCoin size={22} /> 贝壳币 +{earned}</p>{/if}
              <p>首次正确 {t.first} / {t.chars} 字符 · 准确率 {mailAccuracyLabel(t.accuracy)}</p>
              <div class="tiles receipts">
                {#each displayParts as k (k)}
                  {@const speed = partSpeed(draft.parts[k], k)}
                  <div class="cap tile">
                    <small class="l">{PART_NAMES[k]}</small><b class="v">
                      {#if speed === null}<small> 计时不足 </small>{:else}{speed}
                        <small>{k === 'reply' ? '字/分' : '词/分'}</small>{/if}
                    </b>
                  </div>{/each}
              </div>
              {#each displayParts as k (k)}
                {#if draft.parts[k].missed}<p>
                    {PART_NAMES[k]}里第一次打错的位置涉及「{draft.parts[k].missed.replaceAll(
                      ' ',
                      '␣',
                    )}」。
                  </p>{/if}
              {/each}
              {#if hasReply}<details class="sent-text">
                  <summary>查看整封回信</summary>
                  <blockquote>{bottle.replies[draft.choice]}</blockquote>
                </details>{/if}
              <button
                class="cap btn primary"
                onclick={() =>
                  another(bottle?.edition && bottle.edition >= 4 ? bottle.edition : undefined)}
              >
                再捞一瓶 →
              </button>
            {:else if draft.step === 'choose'}
              <h2 tabindex="-1">你想怎么回信？</h2>
              <p>找到收件人了！挑一封你想亲手写的回信。</p>
              {#each bottle.replies as reply, i (reply)}<button
                  class="cap btn reply"
                  onclick={() => {
                    if (draft) {
                      draft.choice = i === 0 ? 0 : 1;
                      step('reply');
                    }
                  }}
                >
                  <b>{i === 0 ? '暖心回信' : '俏皮回信'}</b>{reply.slice(
                    0,
                    reply.search(/[！？。]/) + 1,
                  )}… →
                </button>{/each}
            {:else}
              <h2 tabindex="-1">盖上小八的邮戳</h2>
              <p>写给{bottle.neighbors[bottle.answer]!.name}的明信片已经准备好了。</p>
              {#if hasReply}<details class="sent-text">
                  <summary>查看整封回信</summary>
                  <blockquote>{bottle.replies[draft.choice]}</blockquote>
                </details>{/if}
              <button class="cap btn primary dispatch" disabled={busy} onclick={deliver}>
                {busy ? '正在投递…' : '盖章投递 ✉'}
              </button>
            {/if}
          </div>
        {/if}
      {/if}
    {:else if !error}<p class="mail-status" role="status">正在打开邮袋…</p>{/if}
    {#if error}<p role="alert">
        {error}
        <button
          class="cap btn small"
          onclick={async () => {
            error = '';
            if (!draft || draft.step === 'delivered') await load();
            else if (draft.step === 'seal') await deliver();
            else persist();
          }}
        >
          重试
        </button>
      </p>{/if}
    {#if conflicts.length}
      <details>
        <summary>查看其他窗口更新前保留的输入</summary>
        {#each conflicts as copy (copy.revision)}
          {#each PARTS as segment (segment)}
            {@const inputs = copy.inputs?.[segment]}
            {#if inputs?.length}
              <p>{PART_NAMES[segment]}</p>
              <p>{inputs.map((entry) => entry[2]).join('')}</p>
            {/if}
          {/each}
        {/each}
      </details>
    {/if}
  </main>
</section>

<RestartDialog
  open={segmentRestartOpen && !app.rest && !!part}
  title="要重练这一段吗？"
  message={`会从本段第 ${pageIndex + 1} 页开头重新开始，之前盖好的章都会保留。`}
  cancelLabel="接着练"
  confirmLabel="重练这一段"
  error={segmentRestartError}
  onCancel={cancelSegmentRestart}
  onConfirm={confirmSegmentRestart}
/>

<style>
  .office {
    --mail-ink: #194643;
    --mail-teal: #176961;
    --mail-rule: #c4cfc2;
    --sheet: #fffbef;
    --gutter: clamp(24px, 4.2vw, 70px);
    overflow: auto;
    padding-block: 14px 20px;
    gap: 14px;
    color: var(--mail-ink);
    background-color: #dfeadf;
    background-image: radial-gradient(#b4c8b8 1px, transparent 1px);
    background-size: 16px 16px;
  }
  .office :global(.ptop h1) {
    color: var(--mail-ink);
  }
  .office-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .desktop-segment-restart,
  .mobile-segment-restart {
    min-height: 40px;
  }
  .segment-actions {
    display: none;
  }
  @media (max-width: 700px) {
    .desktop-segment-restart {
      display: none;
    }
    .segment-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  }
  .letter {
    position: relative;
    flex: 1 0 auto;
    display: flex;
    flex-direction: column;
    gap: clamp(14px, 2vh, 24px);
    padding: 24px var(--gutter) clamp(18px, 3vh, 40px);
    background: var(--sheet);
    border: 2px solid var(--mail-ink);
    border-radius: 20px;
    box-shadow: 0 5px 0 #aac1ae;
    overflow: clip;
  }
  .letter::before {
    content: '';
    position: absolute;
    inset: 0 0 auto;
    height: 7px;
    background: repeating-linear-gradient(
      120deg,
      var(--mail-teal) 0 18px,
      var(--sheet) 18px 32px,
      #d46c46 32px 50px,
      var(--sheet) 50px 64px
    );
    z-index: 1;
  }
  .letter h2 {
    margin: 0;
    font: 400 clamp(32px, 3vw, 54px)/1.12 var(--f-head);
    letter-spacing: 0.02em;
    text-wrap: balance;
  }
  .letter h2:focus {
    outline: none;
  }
  .letter p,
  .letter dd {
    overflow-wrap: anywhere;
  }
  .cover {
    padding: 0;
    display: grid;
    grid-template-columns: 1fr 1.04fr;
    gap: 0;
  }
  .cover-art {
    grid-column: 2;
    grid-row: 1;
    position: relative;
    min-width: 0;
    background: #edb64c;
  }
  .cover-art img {
    width: 100%;
    height: 100%;
    position: absolute;
    inset: 0;
    object-fit: cover;
    object-position: 48% center;
  }
  .cover-story {
    grid-column: 1;
    grid-row: 1;
    align-self: center;
    padding: clamp(32px, 4.5vw, 82px);
  }
  .postmark {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 17px;
    font-weight: 750;
    letter-spacing: 0.14em;
  }
  .postmark span {
    display: grid;
    place-items: center;
    width: 44px;
    height: 36px;
    border: 2px dashed var(--mail-teal);
    transform: rotate(-7deg);
    font-size: 25px;
    line-height: 1;
  }
  .cover-story h2 {
    margin: clamp(22px, 4vh, 46px) 0 18px;
    font-size: clamp(40px, 3.8vw, 70px);
    line-height: 1.24;
  }
  .cover-story em {
    font-style: normal;
    color: #aa482e;
  }
  .intro {
    font-size: clamp(17px, 1.22vw, 21px);
    line-height: 1.85;
    max-width: 30em;
  }
  .manifest {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 16px 0;
    margin: clamp(18px, 3vh, 34px) 0;
    border-block: 1px dashed #a6b9a7;
  }
  .manifest div + div {
    border-left: 1px solid #c7d2c4;
    padding-left: clamp(12px, 1.7vw, 30px);
  }
  .manifest dt {
    color: #51685c;
    font-size: 15px;
  }
  .manifest dd {
    font: 800 clamp(26px, 2.3vw, 40px)/1.2 var(--f-num);
  }
  .manifest small {
    font: 600 14px var(--f-body);
  }
  .office .primary {
    background: var(--mail-teal);
    border-color: var(--mail-ink);
    box-shadow: 0 4px 0 var(--mail-ink);
    color: white;
  }
  .office .primary:hover {
    background: #11554f;
  }
  .save-note,
  .rules {
    font-size: 15px;
    line-height: 1.6;
  }
  .save-note {
    margin: 16px 0 6px;
  }
  summary {
    cursor: pointer;
    color: var(--mail-teal);
    font-weight: 700;
  }
  .rules {
    color: #51685c;
  }
  .route-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    list-style: none;
    padding: 0 0 14px;
    border-bottom: 1px dashed var(--mail-rule);
    flex: none;
  }
  .route-strip li {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 15px;
    font-weight: 650;
    color: #626e63;
    white-space: nowrap;
  }
  .route-strip li:not(:last-child) {
    flex: 1;
  }
  .route-strip li:not(:last-child)::after {
    content: '';
    flex: 1;
    margin-inline: clamp(0px, 1.3vw, 22px);
    border-top: 1px dashed #afc1b3;
  }
  .route-strip li span {
    display: grid;
    place-items: center;
    border-radius: 50%;
    width: 25px;
    height: 25px;
    font: 700 16px var(--f-num);
    background: #e6e9df;
  }
  .route-strip .here {
    color: var(--mail-ink);
    font-weight: 800;
  }
  .route-strip .here span {
    background: #ffc153;
    border: 1px solid #ab7630;
  }
  .route-strip .past span {
    background: #cee4da;
    color: var(--mail-teal);
  }
  .task-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .task-heading::before {
    content: '';
    flex: none;
    width: clamp(50px, 5vw, 80px);
    aspect-ratio: 1.12;
    background: url('../art/bottle-harbor.webp') 56% 64% / 200% auto;
    border: 4px solid var(--sheet);
    outline: 1px dashed #879b89;
    transform: rotate(-5deg);
    margin: 5px 8px 5px 2px;
  }
  .task-heading > div {
    flex: 1;
  }
  .task-heading p {
    margin-top: 8px;
    font-size: clamp(16px, 1.2vw, 20px);
    line-height: 1.55;
  }
  .page-count {
    flex: none;
    padding: 6px 14px;
    border: 1px solid #aebdae;
    border-radius: 99px;
    font-weight: 700;
    font-size: 15px;
  }
  .manuscript {
    display: grid;
    gap: 10px;
  }
  .copy {
    font: clamp(26px, 3.8vh, 46px)/1.5 var(--f-type);
    white-space: break-spaces;
    overflow-wrap: anywhere;
    padding: clamp(12px, 2vh, 26px) clamp(18px, 2.1vw, 36px);
    border-left: 5px solid #d8a149;
    background: #f5edda;
    color: #254640;
    min-height: 3.9em;
    border-radius: 0 12px 12px 0;
  }
  .copy.chinese {
    font-family: var(--f-body);
    letter-spacing: 0.045em;
  }
  .copy .done {
    color: #40846d;
  }
  .copy .current {
    background: #ffd777;
    color: var(--mail-ink);
    border-radius: 4px;
    box-shadow: inset 0 -3px var(--mail-teal);
  }
  .copy .space {
    position: relative;
    word-spacing: 0.18em;
  }
  .copy .space::before {
    content: '';
    position: absolute;
    left: 8%;
    right: 8%;
    bottom: 0.25em;
    height: 0.13em;
    border: 0.055em solid currentColor;
    border-top: 0;
    border-radius: 0 0 0.06em 0.06em;
    opacity: 0.6;
  }
  .entry {
    display: flex;
    align-items: baseline;
    gap: 16px;
    min-width: 0;
  }
  .entry label {
    font-size: 16px;
    font-weight: 750;
    flex: none;
  }
  .entry input {
    width: 100%;
    min-width: 0;
    border: 0;
    border-bottom: 2px solid #729388;
    background: transparent;
    padding: 6px 4px;
    font: inherit;
    font-size: 18px;
    color: var(--mail-ink);
    border-radius: 0;
  }
  .entry input:focus {
    outline: none;
    border-color: var(--mail-teal);
    box-shadow: 0 1px var(--mail-teal);
  }
  .entry input::placeholder {
    color: #66796d;
  }
  .mail-meter {
    display: flex;
    align-items: center;
    gap: 12px;
    color: #4a6358;
  }
  .mail-meter progress {
    width: clamp(80px, 12vw, 195px);
    height: 6px;
    appearance: none;
    border: 0;
    background: #dbe3d7;
    border-radius: 8px;
  }
  progress::-webkit-progress-bar {
    background: #dbe3d7;
    border-radius: 8px;
  }
  progress::-webkit-progress-value {
    background: var(--mail-teal);
    border-radius: 8px;
  }
  progress::-moz-progress-bar {
    background: var(--mail-teal);
  }
  .spelling-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .sound-tip {
    font-weight: 750;
  }
  .hint:empty {
    display: none;
  }
  .hint:not(:empty),
  [role='alert'] {
    background: #ffdf9d;
    border-left: 4px solid #aa6326;
    border-radius: 4px;
    padding: 8px 14px;
    font-weight: 700;
    line-height: 1.5;
  }
  .key-guide {
    --kh: clamp(24px, 4.4vh, 51px);
    --key-gap: clamp(4px, 0.7vh, 8px);
    display: grid;
    place-items: center;
    flex: 1;
    margin: 6px calc(0px - var(--gutter)) calc(-1 * clamp(18px, 3vh, 40px));
    padding: clamp(12px, 2.4vh, 28px) var(--gutter) calc(1.6 * var(--row-step));
    background: #edf1e5;
    border-top: 1px dashed var(--mail-rule);
  }
  .key-guide :global(.kb) {
    width: min(100%, clamp(740px, 110vh, 1080px));
    max-width: none;
    padding: clamp(9px, 1.3vh, 17px);
    gap: var(--key-gap);
    border-color: var(--mail-ink);
    background: #d8dfd1;
  }
  .key-guide :global(.k) {
    font-size: clamp(16px, 2.2vh, 24px);
  }
  .key-guide :global(.k.mod) {
    font-size: clamp(11px, 1.5vh, 15px);
  }
  .sorting {
    flex: 1;
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.65fr);
    gap: clamp(24px, 3vw, 52px);
    align-content: center;
    padding-bottom: clamp(8px, 3vh, 32px);
  }
  .clues {
    align-self: start;
    padding: clamp(16px, 1.7vw, 28px);
    border-top: 4px solid var(--mail-teal);
    background: #f2eedb;
    border-radius: 4px;
  }
  .clues h3 {
    font: 400 27px var(--f-head);
  }
  .clues dt {
    color: #995033;
    font-weight: 750;
    margin-top: 14px;
  }
  .clues dd,
  .clues details p {
    font-size: 16px;
    line-height: 1.75;
  }
  .clues details {
    margin-top: 14px;
    border-top: 1px dashed var(--mail-rule);
    padding-top: 12px;
  }
  .clues details p {
    margin-top: 10px;
  }
  .selection {
    align-self: center;
  }
  .selection .hint {
    margin-top: 12px;
  }
  .neighbors {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(12px, 1.5vw, 24px);
  }
  .neighbor {
    display: grid;
    grid-template-columns: minmax(72px, 38%) minmax(0, 1fr);
    align-items: center;
    gap: clamp(14px, 1.3vw, 25px);
    position: relative;
    text-align: left;
    padding: clamp(15px, 1.45vw, 25px);
    min-height: clamp(150px, 21vh, 220px);
    border: 1.5px solid #a7b5a5;
    border-radius: 13px;
    background: #fffdf4;
    color: var(--mail-ink);
    box-shadow: 0 3px 0 #c1cbb9;
  }
  .neighbor:hover,
  .neighbor:focus-visible {
    background: #f2f6e9;
    border-color: var(--mail-teal);
    box-shadow: 0 3px 0 var(--mail-teal);
  }
  .portrait {
    width: 100%;
    aspect-ratio: 1;
    background-image: url('../art/island-neighbors.webp');
    background-origin: padding-box;
    background-size: 400% 200%;
    border: 4px solid #fffdf4;
    outline: 1.5px dashed #839a88;
    transform: rotate(-3deg);
  }
  .neighbor:nth-child(even) .portrait {
    transform: rotate(3deg);
  }
  .recipient {
    display: grid;
    gap: 7px;
  }
  .neighbor strong {
    font: 400 clamp(21px, 1.55vw, 30px)/1.2 var(--f-head);
  }
  .neighbor small {
    display: grid;
    justify-items: start;
    gap: 2px;
    font: 500 clamp(14px, 1.06vw, 18px)/1.45 var(--f-body);
    color: #435b51;
  }
  .neighbor small b {
    margin-top: 6px;
    padding: 1px 7px;
    border: 1px solid #a98760;
    border-radius: 3px;
    color: #895532;
    font: 700 15px var(--f-num);
    letter-spacing: 0.08em;
  }
  .separator {
    display: none;
  }
  .pick-arrow {
    position: absolute;
    top: 14px;
    right: 17px;
    font-size: 20px;
  }
  .dispatch-sheet {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
    width: min(860px, 100%);
    margin: auto;
    padding-block: 20px;
    font-size: 18px;
    line-height: 1.6;
  }
  .dispatch-sheet :global(.stars) {
    margin: 16px 0 2px;
  }
  .reply,
  .sent-text {
    width: 100%;
    text-align: left;
  }
  .reply {
    display: grid;
    gap: 4px;
    background: #f2efdf;
    font-size: 16px;
    font-weight: 400;
  }
  .reply b {
    font-size: 21px;
  }
  .sent-text {
    padding-block: 8px;
  }
  .receipts {
    width: 100%;
  }
  .receipts .tile {
    flex: 1;
  }
  .receipts .v {
    display: block;
  }
  .mail-status {
    margin: auto;
  }
  @media (min-width: 851px) and (max-height: 780px) {
    .sorting {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.7fr);
      gap: 24px;
      padding-bottom: 0;
    }
    .clues {
      padding: 16px 20px;
    }
    .clues dd {
      line-height: 1.6;
    }
    .clues dt,
    .clues details {
      margin-top: 9px;
    }
    .cover-story {
      padding-block: 25px;
    }
    .letter:not(.cover) {
      gap: 10px;
      padding-block: 17px;
    }
    .route-strip {
      padding-bottom: 9px;
    }
    .copy {
      font-size: clamp(25px, 2.1vw, 30px);
      min-height: 3.35em;
      padding-block: 7px;
    }
    .key-guide {
      --kh: clamp(24px, 3.9vh, 31px);
      padding-top: 8px;
      margin-bottom: -17px;
    }
    .dispatch-sheet {
      gap: 12px;
      padding-block: 8px;
    }
  }
  @media (max-width: 850px) {
    .office {
      padding: 10px 12px 18px;
    }
    .cover {
      display: flex;
    }
    .cover-art {
      min-height: 185px;
      max-height: 280px;
      height: 28vh;
    }
    .cover-story {
      align-self: stretch;
      padding: 24px;
    }
    .letter:not(.cover) {
      padding: 18px;
    }
    .sorting {
      grid-template-columns: 1fr;
    }
    .route-strip {
      flex-wrap: wrap;
    }
    .route-strip li:not(:last-child) {
      flex: none;
    }
    .route-strip li:not(:last-child)::after {
      display: none;
    }
    .key-guide {
      margin-inline: -18px;
    }
  }
  @media (max-width: 600px) {
    .key-guide {
      display: none;
    }
    .task-heading {
      align-items: start;
    }
    .task-heading::before {
      display: none;
    }
    .neighbors {
      gap: 10px;
    }
    .neighbor {
      grid-template-columns: 1fr;
    }
    .portrait {
      width: 65px;
    }
    .route-strip li {
      gap: 3px;
      font-size: 13px;
    }
    .route-strip li span {
      width: 19px;
      height: 19px;
    }
    .manifest {
      margin-block: 14px;
    }
  }
</style>
