// 港口报修：设备 × 故障 × 编号模板数据。
export type FacilityId = 'lighthouse' | 'crane' | 'gauge' | 'radio' | 'gate' | 'pump';

export interface FacilityDef {
  readonly id: FacilityId;
  readonly name: string;
  readonly codePrefix: readonly string[];
  readonly faults: readonly {
    readonly symptom: string;
    readonly status: readonly string[];
  }[];
}

export const FACILITIES: readonly FacilityDef[] = [
  {
    id: 'lighthouse',
    name: '灯塔探照灯',
    codePrefix: ['LT', 'BE', 'LM'],
    faults: [
      { symptom: '旋转齿轮有点卡，快录入重启代码！', status: ['ON', 'GO', 'OK'] },
      { symptom: '灯泡一闪一闪，需要校准亮度！', status: ['FIX', 'UP', 'LIT'] },
      { symptom: '海雾来了，急需打开强光模式！', status: ['MAX', 'ON', 'SET'] },
    ],
  },
  {
    id: 'crane',
    name: '码头大吊车',
    codePrefix: ['CR', 'LF', 'HK'],
    faults: [
      { symptom: '吊钩停在半空，录入复位工单！', status: ['OK', 'UP', 'SET'] },
      { symptom: '滑轮吱呀作响，给它发检修指令！', status: ['OIL', 'FIX', 'GO'] },
      { symptom: '货箱等装船，快核对吊车编号！', status: ['RUN', 'OK', 'RDY'] },
    ],
  },
  {
    id: 'gauge',
    name: '潮汐水尺表',
    codePrefix: ['TG', 'WL', 'MS'],
    faults: [
      { symptom: '水位指针歪了，录入归零码！', status: ['OK', 'SET', 'CAL'] },
      { symptom: '浪花拍松了传感器，快恢复读数！', status: ['ON', 'FIX', 'CHK'] },
      { symptom: '涨潮快到了，请确认监测站在线！', status: ['RUN', 'OK', 'UP'] },
    ],
  },
  {
    id: 'radio',
    name: '海风无线电塔',
    codePrefix: ['RD', 'TX', 'FM'],
    faults: [
      { symptom: '电台传出沙沙声，调整频道代码！', status: ['ON', 'TUN', 'OK'] },
      { symptom: '天线被海鸥碰歪，重启信号吧！', status: ['SIG', 'UP', 'FIX'] },
      { symptom: '渔船正在呼叫，快点通联编号！', status: ['HI', 'OK', 'GO'] },
    ],
  },
  {
    id: 'gate',
    name: '防波堤水闸',
    codePrefix: ['GT', 'LK', 'DR'],
    faults: [
      { symptom: '闸门锁扣松了，快发锁定码！', status: ['LCK', 'OK', 'SET'] },
      { symptom: '航道船只进港，输入放行工单！', status: ['OPN', 'GO', 'RUN'] },
      { symptom: '警示灯没亮，检修一下电路吧！', status: ['FIX', 'ON', 'LIT'] },
    ],
  },
  {
    id: 'pump',
    name: '码头补给水泵',
    codePrefix: ['PM', 'WP', 'FL'],
    faults: [
      { symptom: '水管气压不够，录入增压指令！', status: ['UP', 'MAX', 'OK'] },
      { symptom: '滤网有小海草，发一条冲洗码！', status: ['CLN', 'FIX', 'GO'] },
      { symptom: '小船等加淡水，开启水泵编号！', status: ['ON', 'RUN', 'RDY'] },
    ],
  },
];

/** 标点分隔符候选（优先高阶标点，按已学键动态过滤，总能退回到 '.' 或 '/' 或 ' '）。 */
export const REPAIR_SEPS = ['-', ':', '/', '.', ' '] as const;

/** 结尾标点候选（学到 6-1/6-3 时偶尔加感叹号或问号，训练上档 Shift 标点）。 */
export const REPAIR_ENDINGS = ['!', '?'] as const;
