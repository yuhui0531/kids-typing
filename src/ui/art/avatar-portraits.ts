// 头像轮廓和表情为内置插画，沿用海岛的描边和柔和色板。by AI.Coding
import { wildlifePortraits } from './wildlife-portraits';
import { sceneryPortraits } from './scenery-portraits';

export const avatarPortraits = {
  rabbit: {
    label: '垂耳兔',
    bg: '#F5DDF1',
    portrait: `
      <path d="M37 47C18 38 9 18 19 13s24 11 27 29m27 5c19-9 28-29 18-34S67 24 64 42" fill="#FAE9DD"/>
      <path d="M24 22q12 8 15 19m47-19q-12 8-15 19" stroke="#D68DA6" stroke-width="5" fill="none"/>
      <path d="M22 63c0-22 14-31 33-31s33 9 33 31c0 17-15 28-33 28S22 80 22 63Z" fill="#FFF3E7"/>
      <path d="M35 68h6m28 0h6" stroke="#E98AA7" stroke-width="4"/>
      <path d="M50 66q5-4 10 0l-5 5Z" fill="#DE7F9A"/>
      <path d="M55 72q-2 6-7 4m7-4q2 6 7 4" fill="none"/>
      <path d="M42 57h0m26 0h0" stroke-width="7"/>
      <path d="m50 36 6-7 8 2-5 8Z" fill="#9FD5C2"/>
    `,
  },
  panda: {
    label: '熊猫',
    bg: '#D9ECBF',
    portrait: `
      <circle cx="30" cy="33" r="14" fill="#334357"/><circle cx="80" cy="33" r="14" fill="#334357"/>
      <path d="M22 64q-2-29 33-34 35 5 33 34c0 17-14 26-33 26S22 81 22 64Z" fill="#FFF9EF"/>
      <path d="M34 53q8-7 15 0 4 7-2 13-10 7-15-1-3-6 2-12Zm42 0q-8-7-15 0-4 7 2 13 10 7 15-1 3-6-2-12Z" fill="#35445D" stroke="none"/>
      <path d="M42 57h0m26 0h0" stroke="#FFF9EF" stroke-width="5"/>
      <path d="M49 71q6-3 12 0-2 5-6 5t-6-5Z" fill="#35445D"/>
      <path d="M55 77q-2 5-6 2m6-2q2 5 6 2" fill="none"/>
      <path d="M62 33q7-15 23-13-3 15-22 13m6-3 9-6" fill="#79C493" stroke="#346A52" stroke-width="2"/>
    `,
  },
  penguin: {
    label: '企鹅',
    bg: '#CFE9FB',
    portrait: `
      <path d="M23 57q-5-24 16-35 18-10 35 2 18 13 13 36 7 13-2 23-11 11-30 11T25 83q-9-10-2-26Z" fill="#4D678E"/>
      <path d="M55 53q-8-15-21-8-12 8-7 24 7 18 28 18t28-18q5-16-7-24-13-7-21 8Z" fill="#FCF6EB"/>
      <path d="M45 62h0m20 0h0" stroke-width="6"/>
      <path d="M48 68q7-4 14 0-2 7-7 7t-7-7Z" fill="#FFC56B"/>
      <path d="M38 36q20-12 41 1l-4-15q-15-13-31-2Z" fill="#A6D9CC"/>
      <path d="m39 35 39 1 1 7-42-1Z" fill="#68B9AC"/>
      <circle cx="61" cy="15" r="6" fill="#E7F8E9"/>
    `,
  },
  axolotl: {
    label: '六角恐龙',
    bg: '#CFEEF0',
    portrait: `
      <path d="M31 49Q11 34 15 26t15 11q-10-18-2-19t13 23m38 8q20-15 16-23T80 37q10-18 2-19T69 41M29 54q-21-6-21 3t21 6m52-9q21-6 21 3t-21 6" fill="#E684A6" stroke="#844B74"/>
      <path d="M20 63c0-17 14-27 35-27s35 10 35 27S75 88 55 88 20 80 20 63Z" fill="#FFB3C6" stroke="#844B74"/>
      <path d="M32 68h7m32 0h7" stroke="#E579A0" stroke-width="5"/>
      <path d="M41 60h0m28 0h0" stroke-width="6"/>
      <path d="M48 69q7 10 14 0" fill="#FFF1F4" stroke="#844B74"/>
      <path d="M39 46q8-4 17-4" stroke="#FFE7ED" stroke-width="3" fill="none"/>
      <circle cx="72" cy="30" r="3" fill="#FFEF9E" stroke="none"/>
    `,
  },
  owl: {
    label: '月夜猫头鹰',
    bg: '#DEDBF8',
    portrait: `
      <path d="M26 45 23 22l19 12q13-6 26 0l19-12-3 23c14 13 9 41-9 47q-20 10-40 0C17 86 12 58 26 45Z" fill="#9C91D1"/>
      <path d="M55 57q-8-18-22-11-13 7-7 20 5 12 29 11 24 1 29-11 6-13-7-20-14-7-22 11Z" fill="#FCE8C8"/>
      <path d="M41 61h0m28 0h0" stroke-width="7"/>
      <path d="m50 69 5-4 5 4-5 6Z" fill="#F7B461"/>
      <path d="M36 83q3 5 6 0m10 4q3 5 6 0m10-4q3 5 6 0" fill="none" stroke="#67609D" stroke-width="2"/>
      <path d="M57 21q-9 6-8-5a8 8 0 1 0 8 5Z" fill="#FFE49A" stroke="#765F9F" stroke-width="2"/>
    `,
  },
  seal: {
    label: '斑点海豹',
    bg: '#D3EDF6',
    portrait: `
      <path d="M23 71c-2-22 14-40 32-40s34 18 32 40q14 6 10 13-4 6-17 0-10 7-25 7t-25-7q-13 6-17 0-4-7 10-13Z" fill="#A7BCCB" stroke="#4F627D"/>
      <ellipse cx="55" cy="74" rx="22" ry="13" fill="#EAF5F7" stroke="none"/>
      <path d="M39 57h0m32 0h0" stroke-width="6"/>
      <path d="M51 67q4-3 8 0l-4 4Z" fill="#435978" stroke="none"/>
      <path d="M55 71q-3 6-7 3m7-3q3 6 7 3m10-3 9 2m-8-6h9m-44 4-9 2m8-6h-9" fill="none" stroke="#4F627D" stroke-width="2"/>
      <path d="M41 42h0m7-4h0m21 6h0m-5-5h0" stroke="#738DA6" stroke-width="4"/>
      <path d="M75 27q8-8 15-2l-5 4 4 5q-11 3-14-7Z" fill="#FFB073" stroke-width="2"/>
    `,
  },
  'sky-dragon': {
    label: '云翼小龙',
    bg: '#DEEBFF',
    portrait: `
      <g class="avatar-wing" fill="#A2B8F1">
        <path d="M34 65Q12 66 11 38q10 7 15 1l7 12ZM76 65q22 1 23-27-10 7-15 1l-7 12Z"/>
        <path d="m21 48 8 9m60-9-8 9" fill="none" stroke="#6679B7" stroke-width="2"/>
      </g>
      <path d="M36 35q-8-12-4-17 9 0 14 13m28 4q8-12 4-17-9 0-14 13" fill="#FFF0A7"/>
      <path d="M24 63c0-22 12-34 31-34s31 12 31 34c0 17-13 25-31 25S24 80 24 63Z" fill="#BEB1F1"/>
      <ellipse cx="55" cy="69" rx="19" ry="13" fill="#F6E8FC" stroke="none"/>
      <path d="M42 56h0m26 0h0" stroke-width="6"/>
      <path d="M49 69h0m12 0h0m-10 6q4 5 8 0" fill="none"/>
      <path d="m50 39 5-5 5 5-5 6Z" fill="#FFE898"/>
      <path d="M33 65h4m36 0h4" stroke="#EA8EB1" stroke-width="4"/>
      <path d="M13 77q7-5 13 0 4 5-3 7h-9m65-7q7-5 14 0 4 5-3 7h-9" fill="none" stroke="#FFF" stroke-width="3.4"/>
    `,
  },
  'bubble-jelly': {
    label: '泡泡水母',
    bg: '#C9F4F3',
    portrait: `
      <g class="avatar-float">
        <path d="M32 60q-7 16 2 24 4 5 0 10m13-32q7 10 1 20-4 6 0 11m16-31q-7 10-1 20 4 6 0 11m15-33q7 16-2 24-4 5 0 10" fill="none" stroke="#8074AE" stroke-width="4.2"/>
        <path d="M20 56q0-35 35-35t35 35q-2 10-14 8-10 6-21 1-11 5-21-1-12 2-14-8Z" fill="#FFB1D3" stroke="#6C5C96"/>
        <path d="M31 47q4-9 14-12" fill="none" stroke="#FFF0FB" stroke-width="4.5"/>
        <path d="M44 53h0m22 0h0" stroke-width="6"/>
        <path d="M51 57q4 6 8 0" fill="none" stroke="#6C5C96"/>
        <path d="M34 57h5m32 0h5" stroke="#E98DBB" stroke-width="4"/>
      </g>
      <g class="avatar-bubble" fill="#F0FFFF" fill-opacity=".72" stroke="#78BFD2" stroke-width="2">
        <circle cx="15" cy="26" r="5"/><circle cx="89" cy="22" r="6"/><circle cx="95" cy="68" r="4"/>
      </g>
    `,
  },
  'star-ray': {
    label: '星斑蝠鲼',
    bg: '#DADFFF',
    portrait: `
      <g class="avatar-float">
        <path d="M58 66q19 15 15 24-2 6-11 4" stroke="#535D9B" stroke-width="5" fill="none"/>
        <path d="M54 37q-7-9-13-2-13 5-28 3-6-1-4 7 4 16 23 22 15 8 23 12 8-4 23-12 19-6 23-22 2-8-4-7-15 2-28-3-6-7-13 2Z" fill="#9199E6" stroke="#535D9B"/>
        <path d="M31 61q24 0 48 0-11 14-24 18-13-4-24-18Z" fill="#F1E9FF" stroke="none"/>
        <path d="M45 56h0m20 0h0" stroke-width="5.5"/>
        <path d="M51 61q4 5 8 0" stroke="#535D9B" fill="none"/>
        <path d="m24 46 2 3 4 1-4 1-2 3-1-3-4-1 4-1Zm63 0 1 3 4 1-4 1-1 3-2-3-4-1 4-1Z" fill="#FFEEA3" stroke="none"/>
      </g>
      <g class="avatar-spark" fill="#FFDE7A" stroke="none">
        <path d="m34 18 2 5 5 2-5 2-2 5-2-5-5-2 5-2ZM76 9l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/>
        <circle cx="92" cy="82" r="3"/>
      </g>
    `,
  },
  'lantern-moth': {
    label: '萤灯飞蛾',
    bg: '#FDE5B8',
    portrait: `
      <g class="avatar-wing">
        <path d="M49 53C32 25 9 31 12 53q1 13 18 13-10 12 2 19 13 7 21-16m8-16c17-28 40-22 37 0q-1 13-18 13 10 12-2 19-13 7-21-16" fill="#F6A88D" stroke="#805645"/>
        <path d="M29 45q4-2 9 6m43-6q-4-2-9 6m-40 23 4-4m42 4-4-4" stroke="#FFF1C4" stroke-width="4"/>
      </g>
      <path d="M50 44Q42 23 34 25m26 19q8-21 16-19" stroke="#805645" fill="none"/>
      <path d="M41 65q0-21 14-21t14 21q0 21-14 23-14-2-14-23Z" fill="#FFE397" stroke="#805645"/>
      <circle class="avatar-spark" cx="55" cy="77" r="9" fill="#FFFAD6" stroke="none"/>
      <path d="M49 58h0m12 0h0" stroke-width="5"/>
      <path d="M52 65q3 3 6 0" fill="none" stroke="#805645"/>
      <g class="avatar-spark" fill="#F5BB52" stroke="none">
        <path d="m15 19 2 4 4 2-4 1-2 5-1-5-5-1 5-2Zm79 62 1 4 5 2-5 1-1 5-2-5-4-1 4-2Z"/><circle cx="91" cy="24" r="3"/>
      </g>
    `,
  },
  'flame-phoenix': {
    label: '丹羽凤凰',
    bg: '#ffdfb5',
    portrait: `
      <g class="avatar-wing" stroke="#914854">
        <path d="M43 68C20 72 11 53 11 36c8 9 13 6 19 0 1 11 5 14 18 17m19 15c23 4 32-15 32-32-8 9-13 6-19 0-1 11-5 14-18 17" fill="#ef876e"/>
        <path d="M19 49q5 9 16 11m56-11q-5 9-16 11" fill="none" stroke="#ffdc97"/>
      </g>
      <path d="M48 74q-15 5-12 21 9-2 13-11 0 12 6 15 6-5 6-15 4 9 13 11 3-16-12-21" fill="#ed825c" stroke="#914854"/>
      <path d="M37 43q-2-16 10-18-1-12 10-12 0 10 6 12 7-8 16-4l-7 10q15 10 11 29-5 20-28 21-24-1-27-20-2-11 9-18Z" fill="#ffbe74" stroke="#914854"/>
      <path d="M41 54h.1m28 0h.1" stroke-width="7"/><path d="m49 60 6-5 6 5-6 6Z" fill="#ed875a"/>
      <path class="avatar-spark" d="m19 17 3 6 6 3-6 2-3 6-2-6-6-2 6-3Zm70 54 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#fff3a2" stroke="none"/>
    `,
  },
  'moon-rabbit': {
    label: '捣药玉兔',
    bg: '#dddaf6',
    portrait: `
      <path d="M90 32C76 39 67 19 80 12c-15-3-24 15-13 25 8 6 20 5 23-5Z" fill="#ffdf90" stroke="#957ca8"/>
      <g class="avatar-float">
        <path d="M35 54C24 45 13 17 25 14c10-3 22 20 21 34m12 3c-2-18 2-39 12-37 12 3 6 26-2 40" fill="#fff4e7" stroke="#79618d"/>
        <path d="M39 45q-6-19-11-22m36 20q6-10 6-18" fill="none" stroke="#e9a8bd" stroke-width="4"/>
        <path d="M21 67q0-24 32-24 31 0 31 24 0 22-31 22T21 67Z" fill="#fff4e7" stroke="#79618d"/>
        <path d="M40 64h.1m27 0h.1" stroke-width="6"/><path d="m49 69 5-2 5 2-5 4Z" fill="#e7a0b0" stroke="#79618d"/>
        <path d="M61 83h27l-4 11H66Z" fill="#9fcfc4" stroke="#527f81"/><path d="m75 85 9-13" stroke="#95684b" stroke-width="5"/>
      </g>
      <path class="avatar-spark" d="m16 70 2 5 5 2-5 2-2 5-2-5-5-2 5-2Zm77-21 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#fff7b2" stroke="none"/>
    `,
  },
  'reef-turtle': {
    label: '巡海小龟',
    bg: '#c1ece5',
    portrait: `
      <g class="avatar-float">
        <path d="M42 74q-13 22-24 14-6-8 10-20m33 8q20 16 29 7 5-9-12-15" fill="#73c3a0" stroke="#356f69"/>
        <path d="M16 68q-2-29 32-30 32 0 37 29-6 14-33 14T16 68Z" fill="#70ae78" stroke="#356f69"/>
        <path d="m26 63 10-11 11 4 7 12-10 8m3-20 14-6 11 11m-36-9-3-9m21 25 14 2" fill="none" stroke="#dbe89b"/>
        <path d="M55 57q-1-22 20-25 21 0 23 19 1 19-22 21-20 1-21-15Z" fill="#a3dda6" stroke="#356f69"/>
        <path d="M71 51h.1m15 0h.1" stroke-width="5"/><path d="M76 58q4 5 8 0" fill="none" stroke="#356f69"/>
      </g>
      <g class="avatar-bubble" fill="#e7fff6" stroke="#7ccac7" stroke-width="2"><circle cx="18" cy="30" r="5"/><circle cx="30" cy="18" r="3"/><circle cx="90" cy="20" r="6"/></g>
    `,
  },
  'sprout-robot': {
    label: '芽芽机器人',
    bg: '#dfefd2',
    portrait: `
      <g class="avatar-float">
        <path d="M55 40V26q-15 0-19-13 15-4 20 11 3-17 19-17-1 15-19 20" fill="#83ba76" stroke="#467564"/>
        <rect x="17" y="53" width="14" height="21" rx="6" fill="#86a9bc"/><rect x="79" y="53" width="14" height="21" rx="6" fill="#86a9bc"/>
        <rect x="26" y="38" width="58" height="49" rx="15" fill="#b9d2d4" stroke="#4f6974"/>
        <rect x="35" y="48" width="40" height="27" rx="9" fill="#385861"/>
        <path d="M44 58h.1m22 0h.1" stroke="#e0ffa7" stroke-width="6"/><path d="M51 64q4 5 8 0" fill="none" stroke="#e0ffa7"/>
        <circle class="avatar-spark" cx="55" cy="81" r="2.8" fill="#fff1a3" stroke="none"/>
      </g>
      <path d="M11 35h10m-5-5v10m72 43h10m-5-5v10" stroke="#9ac17e"/>
    `,
  },
  'snow-ermine': {
    label: '雪原白鼬',
    bg: '#d6ebf9',
    portrait: `
      <path d="M68 83q14-18 25-13 10 7-1 18-7 7-27 4" fill="#fff5ec" stroke="#617891"/>
      <path d="M92 70q10-1 10 7-2 8-11 10-4-7 1-17Z" fill="#596782" stroke="none"/>
      <circle cx="29" cy="39" r="12" fill="#fff5ec" stroke="#617891"/><circle cx="70" cy="38" r="11" fill="#fff5ec" stroke="#617891"/>
      <path d="M19 63q0-25 31-26 27 0 29 24 0 24-28 26T19 63Z" fill="#fff7ef" stroke="#617891"/>
      <path d="M39 58h.1m23 0h.1" stroke-width="6"/><path d="M46 65h9l-4 5Z" fill="#62718b"/><path d="M51 70q-2 5-6 3m6-3q2 5 6 3" fill="none"/>
      <path d="M29 79q20 7 40-2l2 8q-23 11-44 2Z" fill="#82a9d0" stroke="#617891"/><path d="m66 82 6 13 8-4-8-12" fill="#93b6d7" stroke="#617891"/>
      <g class="avatar-spark" stroke="#fff" stroke-width="2.5"><path d="M18 18v14m-6-10 12 6m-12 0 12-6m66-4v14m-6-10 12 6m-12 0 12-6"/></g>
    `,
  },
  'whale-mail': {
    label: '鲸灯邮差',
    bg: '#d5eff5',
    portrait: `
      <g class="avatar-float" stroke="#476984">
        <path d="M78 61q13-20 25-16-1 9-10 13 6 0 9 6-11 7-24 3" fill="#82c3d9"/>
        <path d="M12 65c0-22 16-35 38-35 16 0 27 7 34 20 8 15-7 32-29 35-26 4-43-3-43-20Z" fill="#87bce4"/>
        <path d="M16 73q16 3 31-3 16-6 28 1-8 13-25 15-27 3-34-13Z" fill="#e4f5f5" stroke="none"/>
        <path d="M60 68q11-4 9 6-2 7-13 5" fill="#76a9d8"/>
        <path d="M29 58h.1m22 0h.1" stroke="#2b4056" stroke-width="6"/>
        <path d="M37 64q3 5 7 0" fill="none"/>
        <path d="M21 65h4m30 0h4" stroke="#e3a8b6" stroke-width="3.5"/>
        <rect x="48" y="37" width="22" height="15" rx="3" fill="#fff1bf" stroke="#987453" stroke-width="2"/>
        <path d="m49 40 10 6 10-6" fill="none" stroke="#987453" stroke-width="1.8"/>
        <circle cx="59" cy="46" r="2.3" fill="#e5878e" stroke="none"/>
      </g>
      <g class="avatar-bubble" fill="#fff4be" stroke="#d0a167" stroke-width="1.7">
        <path d="m36 16 3 5 5 3-5 2-3 5-3-5-5-2 5-3Z"/>
        <circle cx="50" cy="17" r="2.5"/><circle cx="26" cy="32" r="2"/>
      </g>
    `,
  },
  'dandelion-hedgehog': {
    label: '蒲公英刺猬',
    bg: '#f1edcb',
    portrait: `
      <path d="m20 61-4-13 11 2-1-15 12 5 5-15 8 10 11-12 5 10 13-5 1 11 12 2-4 10 10 6-8 7 4 10-15 5-5 8H35C22 87 16 76 20 61Z" fill="#a5786a" stroke="#694f50"/>
      <path d="M26 67q0-22 22-26c11-2 23 8 24 19 1 10-7 24-26 25-11 0-20-6-20-18Z" fill="#ffe5c0" stroke="#694f50"/>
      <path d="M53 49q-5-9 2-10 8 1 5 11" fill="#f5bd9d" stroke="#694f50" stroke-width="2"/>
      <path d="M38 60h.1m16 3h.1" stroke="#443946" stroke-width="5.7"/>
      <path d="m27 63 8 3-4 4q-4 0-4-7Z" fill="#704d55" stroke="none"/>
      <path d="M38 70q3 5 7 2m24 5 4 7m-32-1-2 4" fill="none" stroke="#694f50" stroke-width="2"/>
      <g class="avatar-sway" fill="none" stroke="#74916d" stroke-width="2">
        <path d="M67 77Q81 57 81 29m-7 37 12-6m-10 2-3-9"/>
        <circle cx="81" cy="24" r="9" fill="#fff7dd" stroke="#d1b87c"/>
        <path d="m75 18 6 6 6-6m-6 6v8m-8-8h16" stroke="#d2b67f" stroke-width="1.2"/>
      </g>
      <g class="avatar-bubble" fill="none" stroke="#c8a76c" stroke-width="1.5">
        <path d="m94 20 3-5m-6-1 5 3 4-3M61 15l3-4m-6-1 5 3 4-3"/>
      </g>
    `,
  },
  'paperboat-crab': {
    label: '纸舟小蟹',
    bg: '#d9f1e7',
    portrait: `
      <g class="avatar-sway" stroke="#974d60">
        <path d="M32 62 17 52 12 34m65 28 15-10 6-18" fill="none" stroke-width="5"/>
        <path d="M12 42C4 38 3 28 9 23l5 9 7-8c7 7 5 16-1 20-3 2-5 0-8-2Zm86 0c8-4 9-14 3-19l-5 9-7-8c-7 7-5 16 1 20 3 2 5 0 8-2Z" fill="#f6938f"/>
      </g>
      <path d="m35 69-13 5 3 7m10-5-8 10m48-17 13 5-3 7m-10-5 8 10" fill="none" stroke="#ad6470" stroke-width="3"/>
      <path d="M27 65q0-20 28-20t28 20q0 19-28 19T27 65Z" fill="#ffad9e" stroke="#974d60"/>
      <path d="M43 60h.1m24 0h.1" stroke="#503c50" stroke-width="6.5"/>
      <path d="M51 66q4 6 8 0" fill="none" stroke="#774451"/>
      <path d="M35 67h4m32 0h4" stroke="#eb7c8c" stroke-width="3.5"/>
      <path d="m30 39 15 4 10-14 10 14 15-4-10 13H40Z" fill="#fff1ca" stroke="#a27d63" stroke-width="2.1"/>
      <path d="m45 43 10 6 10-6m-10-14v20" fill="none" stroke="#ddab82" stroke-width="1.5"/>
      <path class="avatar-spark" d="M23 93q7 6 14 0m36 0q7 6 14 0" fill="none" stroke="#75b9ae" stroke-width="2.4"/>
    `,
  },
  'stardust-puppy': {
    label: '星尘小犬',
    bg: '#e8e3fa',
    portrait: `
      <g class="avatar-sway">
        <path d="M72 80q20-1 20-14c0-4 6-6 9-2 7 13-7 26-31 25Z" fill="#bcb0dc" stroke="#665678"/>
        <path d="M93 65q5 0 8 4m-10 8q4 2 7 1" fill="none" stroke="#796796" stroke-width="2"/>
      </g>
      <path d="M36 33c-7-10-19-8-24 1-4 9-5 29 3 32 9 4 15-15 19-18m40-15c7-10 19-8 24 1 4 9 5 29-3 32-9 4-15-15-19-18" fill="#967dad" stroke="#605272"/>
      <path d="M25 61q0-28 30-28t30 28q0 25-30 25T25 61Z" fill="#dfcaec" stroke="#605272"/>
      <path d="M45 49q13-9 23-2 8 7 0 12-6 2-10 12-9 6-19 1-8-3-6-10 2-6 12-13Z" fill="#fff1e9" stroke="none"/>
      <path d="M42 58h.1m26 0h.1" stroke="#46384e" stroke-width="6.5"/>
      <path d="m50 65 5-2 5 2-5 5Z" fill="#765a83" stroke="none"/>
      <path d="M55 70q-2 5-6 3m6-3q2 5 6 3" fill="none" stroke="#765a83" stroke-width="2"/>
      <path d="M38 81q17 8 34 0l-2 7q-15 7-30 0Z" fill="#86b9d8" stroke="#605c83" stroke-width="2"/>
      <path class="avatar-spark" d="m55 85 2 4 5 1-4 3 1 4-4-2-4 2 1-4-4-3 5-1ZM30 17l2 4 4 2-4 1-2 4-2-4-4-1 4-2Zm51-6 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#ffe8a3" stroke="none"/>
    `,
  },
  'peach-cloud-bee': {
    label: '桃云蜜蜂',
    bg: '#fff7dc',
    gradient: ['#fff3aa', '#ffcfbc', '#ffc9dd'],
    portrait: `
      <path d="M15 76q3-9 11-6 3-10 11-7 4 1 6 6 11-1 12 7Z" fill="#fffaf0" stroke="#e7b9b4" stroke-width="2"/>
      <g class="avatar-wing" fill="#fffcf0" stroke="#bb91a5">
        <path d="M50 47C31 39 23 19 36 17q17-2 21 25-2-30 13-29c16 0 14 23-4 34Z"/>
        <path d="M41 22q9 8 10 17m23-19q-10 5-12 17" fill="none" stroke="#e9bfc6" stroke-width="1.8"/>
      </g>
      <g class="avatar-float" stroke="#9c6d78">
        <path d="M26 61c0-17 13-25 28-25 20 0 32 10 32 25S72 86 54 86c-16 0-28-8-28-25Z" fill="url(#portrait-wash)"/>
        <path d="M63 40q14 19 3 43m8-39q12 15 3 33" fill="none" stroke="#e99a9c" stroke-width="3.8"/>
        <path d="M45 37q-3-11-12-12m19 11q1-10 8-13" fill="none" stroke="#9c6d78" stroke-width="2"/>
        <circle cx="33" cy="25" r="2.5" fill="#ed9fb3"/><circle cx="60" cy="23" r="2.5" fill="#ed9fb3"/>
        <path d="M38 58h.1m15 0h.1" stroke="#59445a" stroke-width="5.8"/>
        <path d="M42 64q4 5 8 0" fill="none" stroke-width="2"/>
        <path d="M33 64h3m19 0h3" stroke="#ed9aa9" stroke-width="2.2"/>
      </g>
      <path class="avatar-spark" d="m89 23 2 5 5 2-5 2-2 5-2-5-5-2 5-2Zm5 51 2 3 3 2-3 1-2 4-1-4-4-1 4-2Z" fill="#fff5bc" stroke="#d8a977" stroke-width="1.4"/>
    `,
  },
  'mint-seahorse': {
    label: '薄荷海马',
    bg: '#e8fff6',
    gradient: ['#cdf8d9', '#bceff6', '#dfdcff'],
    portrait: `
      <g class="avatar-float" stroke="#638ba1">
        <path d="M41 37q5-19 19-19 17 1 23 17 4 10-7 15l-9 4q-4 3 1 9 13 15 2 26-10 12-23 6-11-6-4-15 4-5 10-2 3 2 1 5-6-2-5 4 2 6 11 1 6-5-4-14-17-12-15-24l-10 4-9-5 2-6Z" fill="url(#portrait-wash)"/>
        <path d="M41 37q-5-8 0-13l6 2 3-8 7 1 5-8 6 7m12 14q6 1 9 6l-7 7" fill="#b6e7e2" stroke-width="2.2"/>
        <path d="M55 35h.1" stroke="#4b6279" stroke-width="6.4"/>
        <path d="M46 44h4m-20 4q4 2 7 0" fill="none" stroke="#a884b7" stroke-width="2.5"/>
        <path d="M55 52q-12 3-5 9 7 5 12 1-7 4-2 10 6 4 11 2" fill="none" stroke="#fff8ed" stroke-width="3"/>
        <path d="M67 55c13-8 20-2 15 5-3 5-8 6-14 4" fill="#dbdafa" stroke="#86a5c2" stroke-width="2"/>
      </g>
      <g class="avatar-bubble" fill="#f5ffff" stroke="#9bc9d7" stroke-width="1.6">
        <circle cx="18" cy="29" r="4"/><circle cx="24" cy="19" r="2.5"/><circle cx="84" cy="19" r="4.2"/><circle cx="94" cy="31" r="2.4"/><circle cx="24" cy="74" r="5"/>
      </g>
    `,
  },
  'berry-butterfly': {
    label: '星莓蝶',
    bg: '#fff0fa',
    gradient: ['#ffcfe4', '#e2d5ff', '#c6edff'],
    portrait: `
      <g class="avatar-wing" stroke="#9b7bb0">
        <path d="M51 56C24 16 7 22 12 46q3 10 15 14-17 5-12 18 7 21 34 0m10-22c27-40 44-34 39-10q-3 10-15 14 17 5 12 18-7 21-34 0" fill="url(#portrait-wash)"/>
        <path d="M39 55q-20-8-20-18 15 0 20 18Zm0 11q-16 2-16 10 9 6 16-10Zm32-11q20-8 20-18-15 0-20 18Zm0 11q16 2 16 10-9 6-16-10Z" fill="#fff3f9" stroke="#b8a0c6" stroke-width="1.7"/>
        <path d="m27 46 1 3 3 1-3 1-1 3-1-3-3-1 3-1Zm56 0 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#fff1ac" stroke="none"/>
      </g>
      <path d="M50 47q-6-16-13-16m23 16q6-16 13-16" fill="none" stroke="#9372aa" stroke-width="2"/>
      <path d="M43 65q0-22 12-22t12 22q0 24-12 24T43 65Z" fill="#fff0f7" stroke="#8a709f"/>
      <path d="M49 59h.1m12 0h.1" stroke="#594564" stroke-width="5.2"/>
      <path d="M52 65q3 4 6 0" fill="none" stroke="#8a709f" stroke-width="1.8"/>
      <path d="M51 76q4-4 8 0-4 4-8 0Z" fill="#f4a9c9" stroke="none"/>
      <g class="avatar-spark" fill="#f8c978" stroke="none">
        <path d="m22 15 2 4 4 2-4 1-2 4-1-4-4-1 4-2Zm67 1 1 4 4 1-4 1-1 4-1-4-4-1 4-1Z"/>
        <circle cx="87" cy="84" r="2"/><circle cx="23" cy="87" r="1.8"/>
      </g>
    `,
  },
  ...wildlifePortraits,
  ...sceneryPortraits,
} as const;
