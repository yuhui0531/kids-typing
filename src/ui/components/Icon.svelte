<!-- 家长区用的线条小图标（自绘，粗圆头描边，颜色跟随文字） -->
<script lang="ts" module>
  const PATHS = {
    copy: 'M9.5 8h9A1.5 1.5 0 0 1 20 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8 18.5v-9A1.5 1.5 0 0 1 9.5 8z M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8',
    paste:
      'M15.5 5h1.5A2 2 0 0 1 19 7v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h1.5 M9.5 3h5a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M9 12h6 M9 16h4',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    eye: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
    eyeOff:
      'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z M4 4l16 16',
    sync: 'M19.5 10.5A7.5 7.5 0 0 0 6 6.5 M4.5 3.5v4h4 M4.5 13.5A7.5 7.5 0 0 0 18 17.5 M19.5 20.5v-4h-4',
    download: 'M12 4v11 M7 10.5l5 5 5-5 M5 20h14',
    upload: 'M12 15.5V4.5 M7 9l5-5 5 5 M5 20h14',
    trash: 'M4.5 7h15 M9.5 7V4.5h5V7 M6.5 7l1 13h9l1-13 M10.5 11v5.5 M13.5 11v5.5',
    cloud: 'M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.8 8.6a4.6 4.6 0 0 1-.8 9.9z',
    lock: 'M7.5 10.5h9a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18v-5a2.5 2.5 0 0 1 2.5-2.5z M8 10.5V8a4 4 0 0 1 8 0v2.5 M12 14.5v2',
    box: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v2A1.5 1.5 0 0 1 19 9.5H5A1.5 1.5 0 0 1 3.5 8V6A1.5 1.5 0 0 1 5 4.5z M5 9.5v9A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-9 M10 13.5h4',
    users:
      'M9 5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z M2.5 20a6.5 6.5 0 0 1 13 0 M16 5.2a3.5 3.5 0 0 1 0 6.6 M18 14.5a6.5 6.5 0 0 1 3.5 5.5',
    back: 'M14.5 5l-7 7 7 7',
    link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1 M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1',
    off: 'M12 3.5v8 M6.6 6.6a7.5 7.5 0 1 0 10.8 0',
  } as const;
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 22 }: { name: IconName; size?: number } = $props();
</script>

<svg
  class="icon"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2.2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={PATHS[name]} />
</svg>
