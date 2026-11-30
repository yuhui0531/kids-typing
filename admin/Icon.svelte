<script lang="ts">
  // 后台导航的线条图标。by AI.Coding
  let { name }: { name: string } = $props();
  const paths: Record<string, string> = {
    dashboard: 'M3 3h7v8H3z M14 3h7v5h-7z M3 15h7v6H3z M14 12h7v9h-7z',
    families: 'M2 11 12 3l10 8 M5 10v11h14V10 M10 21v-7h4v7',
    members:
      'M15 20v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M16 4a4 4 0 0 1 0 7 M18 14q4 1 4 6',
    records: 'M4 5h16v15H4z M8 9h8 M8 13h5 M8 17h3',
    audit: 'M4 4h16v16H4z M7 9l2 2 4-4 M8 16h8',
    account: 'M3 6h10m4 0h4 M3 12h3m4 0h11 M3 18h12m4 0h2 M13 3v6 M7 9v6 M16 15v6',
    island:
      'M2 17q5-8 10-5 4-1 10 5 M3 20q4 2 9 0 5 2 9 0 M12 12l1-8 M13 4q-4-4-8 2 4-2 8-2 4-4 8 1-5-1-8-1',
  };
</script>

<svg
  viewBox="0 0 24 24"
  width="20"
  height="20"
  fill="none"
  stroke="currentColor"
  stroke-width="1.6"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={paths[name]} />
</svg>
